import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import { accessLog } from './accesslog.js'
import { authenticate, login, rejectUnauthenticated } from './auth.js'
import { config } from './config.js'
import { propagationHeaders, requestContext } from './context.js'
import { log } from './logger.js'
import { registry, stats } from './metrics.js'
import { authorize } from './policy.js'
import { productCircuit, reviewCircuit } from './resilience.js'

const PORT = config.port
const PRODUCT_URL = config.services.product.url
const CART_URL = config.services.cart.url
const REVIEW_URL = config.services.review.url
const ORDER_URL = config.services.order.url
const CATALOG_CACHE_MAX_AGE_MS = 5 * 60 * 1000

const app = express()
let lastKnownCatalog = null

app.use(cors({ exposedHeaders: ['X-Request-Id'] }))
app.use(requestContext)
app.use(accessLog)

app.get('/health', (req, res) => {
  res.json({ status: 'ok' })
})

// Login dan profil dijawab oleh gateway sendiri, bukan diteruskan ke service.
const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.LOGIN_LIMIT ?? 10),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Terlalu banyak percobaan login, coba lagi sebentar lagi' },
})

app.post('/auth/login', loginLimiter, express.json(), login)

app.get('/auth/me', authenticate, (req, res) => {
  if (!req.user) return rejectUnauthenticated(req, res)
  res.json({ message: 'Berhasil mengambil profil', data: req.user })
})

// Semua request lainnya: baca token, lalu periksa aturan akses.
app.use(authenticate)
app.use(authorize)

// Metrics dalam format teks Prometheus, khusus admin.
app.get('/metrics', (req, res) => {
  res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8').send(registry.render())
})

// Ringkasan yang sama dalam JSON, dibaca oleh tools/monitor.js.
app.get('/health/stats', (req, res) => {
  res.json({ message: 'Berhasil', data: stats() })
})

// Keadaan semua circuit breaker, khusus admin.
app.get('/health/circuits', (req, res) => {
  res.json({
    message: 'Berhasil',
    data: [
      { name: 'product-service', state: 'closed', failures: 0, retryAfterMs: 0 },
      { name: 'review-service', state: 'closed', failures: 0, retryAfterMs: 0 },
    ],
  })
})

function getChaosHeaders(req) {
  const headers = {}
  for (const name of ['x-chaos-mode', 'x-chaos-delay-ms', 'x-chaos-status']) {
    const value = req.get(name)
    if (value) headers[name] = value
  }
  return headers
}

app.get('/catalog', async (req, res) => {
  let productPayload

  try {
    productPayload = await productCircuit.fire(
      `${PRODUCT_URL}/products`,
      { headers: { ...propagationHeaders(), ...getChaosHeaders(req) } },
    )
    if (!Array.isArray(productPayload?.data)) {
      log.error('Product Service mengembalikan format katalog yang tidak valid', { requestId: req.id })
      return res.status(502).json({ message: 'Respons katalog produk tidak valid' })
    }
  } catch (error) {
    log.error('Product Service gagal', { requestId: req.id, error })
    if (lastKnownCatalog && Date.now() - lastKnownCatalog.cachedAt <= CATALOG_CACHE_MAX_AGE_MS) {
      log.warn('Fallback katalog dijalankan: memakai cache terakhir yang masih valid', {
        requestId: req.id,
        ageMs: Date.now() - lastKnownCatalog.cachedAt,
      })
      return res.json({
        message: 'Product Service tidak tersedia; menampilkan katalog cache',
        data: lastKnownCatalog.data,
        fallback: true,
        cachedAt: new Date(lastKnownCatalog.cachedAt).toISOString(),
      })
    }

    log.warn('Fallback katalog tidak tersedia: belum ada cache valid', { requestId: req.id })
    return res.status(503).json({
      message: 'Katalog sementara tidak tersedia dan cache fallback belum tersedia',
      fallback: false,
    })
  }

  const products = await Promise.all(
    productPayload.data.map(async (product) => {
      try {
        const reviewPayload = await reviewCircuit.fire(
          `${REVIEW_URL}/reviews/product/${product.id}`,
          { headers: propagationHeaders() },
        )
        return { ...product, rating: reviewPayload?.data?.summary ?? null }
      } catch (error) {
        log.error('Review Service gagal', { requestId: req.id, productId: product.id, error })
        log.warn('Fallback rating dijalankan: rating=null', { requestId: req.id, productId: product.id })
        return { ...product, rating: null }
      }
    }),
  )

  lastKnownCatalog = { data: products, cachedAt: Date.now() }
  res.json({ message: 'Berhasil mengambil katalog produk', data: products })
})

// Sebelum diteruskan, buang header identitas dari client, lalu isi dengan
// identitas yang sudah diverifikasi gateway.
function forwardIdentity(proxyReq, req) {
  proxyReq.removeHeader('authorization')
  proxyReq.removeHeader('x-user-id')
  proxyReq.removeHeader('x-user-role')

  if (req.user) {
    proxyReq.setHeader('X-User-Id', String(req.user.id))
    proxyReq.setHeader('X-User-Role', req.user.role)
  }

  // ID request ikut ke service supaya satu request bisa ditelusuri di semua log.
  proxyReq.setHeader('X-Request-Id', req.id)

  // Kalau body sudah dibaca gateway, kirim ulang ke service.
  fixRequestBody(proxyReq, req)
}

const routes = {
  '/products': PRODUCT_URL,
  '/carts': CART_URL,
  '/reviews': REVIEW_URL,
  '/api': ORDER_URL,
}

for (const [path, target] of Object.entries(routes)) {
  app.use(
    createProxyMiddleware({
      target,
      changeOrigin: true,
      pathFilter: path,
      on: { proxyReq: forwardIdentity },
    }),
  )
}

app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Body request harus berupa JSON yang valid' })
  }

  log.error('kesalahan tak terduga di gateway', { error, stack: error.stack })
  res.status(500).json({ message: 'Terjadi kesalahan di gateway' })
})

app.listen(PORT, (error) => {
  if (error) {
    log.error('Gateway gagal berjalan', { error })
    process.exit(1)
  }

  log.info(`Gateway di http://localhost:${PORT}`, { port: PORT, logLevel: config.logLevel })
})
