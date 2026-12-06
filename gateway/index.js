import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import { authenticate, login, rejectUnauthenticated } from './auth.js'
import { authorize } from './policy.js'

const PORT = process.env.PORT ?? 8080
const PRODUCT_URL = process.env.PRODUCT_URL ?? 'http://localhost:3000'
const CART_URL = process.env.CART_URL ?? 'http://localhost:3001'
const REVIEW_URL = process.env.REVIEW_URL ?? 'http://localhost:3002'
const ORDER_URL = process.env.ORDER_URL ?? 'http://localhost:3003'

const app = express()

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

app.get('/catalog', async (req, res) => {
  let productPayload

  try {
    const response = await fetch(`${PRODUCT_URL}/products`, {
      signal: AbortSignal.timeout(5000),
    })

    if (!response.ok) {
      console.error(`Product Service gagal mengambil katalog: HTTP ${response.status}`)
      return res.status(502).json({ message: 'Gagal mengambil katalog produk' })
    }

    productPayload = await response.json()
    if (!Array.isArray(productPayload?.data)) {
      console.error('Product Service mengembalikan format katalog yang tidak valid')
      return res.status(502).json({ message: 'Respons katalog produk tidak valid' })
    }
  } catch (error) {
    console.error('Gagal terhubung ke Product Service:', error)
    return res.status(error.name === 'TimeoutError' ? 504 : 502).json({
      message: 'Tidak dapat mengambil katalog produk',
    })
  }

  const products = await Promise.all(
    productPayload.data.map(async (product) => {
      try {
        const response = await fetch(`${REVIEW_URL}/reviews/product/${product.id}`, {
          signal: AbortSignal.timeout(5000),
        })

        if (!response.ok) {
          throw new Error(`Review Service merespons dengan status ${response.status}`)
        }

        const reviewPayload = await response.json()
        return { ...product, rating: reviewPayload?.data?.summary ?? null }
      } catch (error) {
        console.error(`Gagal mengambil rating produk ${product.id}:`, error)
        return { ...product, rating: null }
      }
    }),
  )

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