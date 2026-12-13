import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import { authenticate, login, rejectUnauthenticated } from './auth.js'
import { authorize } from './policy.js'
import { productCircuit, reviewCircuit } from './resilience.js'

const PORT = process.env.PORT ?? 8080
const PRODUCT_URL = process.env.PRODUCT_URL ?? 'http://localhost:3000'
const CART_URL = process.env.CART_URL ?? 'http://localhost:3001'
const REVIEW_URL = process.env.REVIEW_URL ?? 'http://localhost:3002'
const ORDER_URL = process.env.ORDER_URL ?? 'http://localhost:3003'
const CATALOG_CACHE_MAX_AGE_MS = 5 * 60 * 1000

const app = express()
let lastKnownCatalog = null

app.use(cors())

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
      { headers: getChaosHeaders(req) },
    )
    if (!Array.isArray(productPayload?.data)) {
      console.error('Product Service mengembalikan format katalog yang tidak valid')
      return res.status(502).json({ message: 'Respons katalog produk tidak valid' })
    }
  } catch (error) {
    console.error('[resilience] Product Service gagal:', error.message)
    if (lastKnownCatalog && Date.now() - lastKnownCatalog.cachedAt <= CATALOG_CACHE_MAX_AGE_MS) {
      console.warn('[resilience] Fallback katalog dijalankan: memakai cache terakhir yang masih valid')
      return res.json({
        message: 'Product Service tidak tersedia; menampilkan katalog cache',
        data: lastKnownCatalog.data,
        fallback: true,
        cachedAt: new Date(lastKnownCatalog.cachedAt).toISOString(),
      })
    }

    console.warn('[resilience] Fallback katalog tidak tersedia: belum ada cache valid')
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
        )
        return { ...product, rating: reviewPayload?.data?.summary ?? null }
      } catch (error) {
        console.error(`[resilience] Review Service gagal untuk produk ${product.id}: ${error.message}`)
        console.warn(`[resilience] Fallback rating dijalankan untuk produk ${product.id}: rating=null`)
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

  console.error(error)
  res.status(500).json({ message: 'Terjadi kesalahan di gateway' })
})

app.listen(PORT, (error) => {
  if (error) {
    console.error(`Gateway gagal berjalan: ${error.message}`)
    process.exit(1)
  }

  console.log(`Gateway di http://localhost:${PORT}`)
})