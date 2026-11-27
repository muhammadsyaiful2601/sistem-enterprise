// Gateway API Gateway — memproksi permintaan client ke microservice yang sesuai
import express from 'express'
import cors from 'cors'
import { createProxyMiddleware } from 'http-proxy-middleware'

const PORT = process.env.PORT ?? 8080
const PRODUCT_URL = process.env.PRODUCT_URL ?? 'http://localhost:3000'
const CART_URL = process.env.CART_URL ?? 'http://localhost:3001'
const REVIEW_URL = process.env.REVIEW_URL ?? 'http://localhost:3002'
const ORDER_URL = process.env.ORDER_URL ?? 'http://localhost:3003'

const app = express()
app.set('json spaces', 2)
app.use(cors())

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'api-gateway' })
})

app.get('/catalog', async (_req, res) => {
  let productResponse

  try {
    productResponse = await fetch(`${PRODUCT_URL}/products`)
  } catch (error) {
    console.error('Product service tidak dapat dihubungi:', error)
    return res.status(503).json({
      message: 'Product service tidak dapat dihubungi, coba lagi nanti',
    })
  }

  if (!productResponse.ok) {
    return res.status(502).json({
      message: 'Product service mengembalikan error',
    })
  }

  let products
  try {
    const productPayload = await productResponse.json()
    if (!Array.isArray(productPayload.data)) {
      return res.status(502).json({
        message: 'Product service mengembalikan data yang tidak valid',
      })
    }
    products = productPayload.data
  } catch (error) {
    console.error('Respons product service tidak valid:', error)
    return res.status(502).json({
      message: 'Product service mengembalikan data yang tidak valid',
    })
  }

  const catalog = await Promise.all(
    products.map(async (product) => {
      try {
        const reviewResponse = await fetch(
          `${REVIEW_URL}/reviews/product/${product.id}`,
        )
        if (!reviewResponse.ok) {
          console.warn(
            `Review service mengembalikan HTTP ${reviewResponse.status} untuk produk ${product.id}`,
          )
          return { ...product, rating: null }
        }

        const reviewPayload = await reviewResponse.json()
        const summary = reviewPayload?.data?.summary
        return {
          ...product,
          rating: summary?.total_reviews > 0 ? summary : null,
        }
      } catch (error) {
        console.warn(
          `Rating produk ${product.id} tidak dapat diambil:`,
          error,
        )
        return { ...product, rating: null }
      }
    }),
  )

  return res.json({ message: 'Berhasil mengambil katalog', data: catalog })
})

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
      pathFilter: (pathname) => pathname === path || pathname.startsWith(`${path}/`),
    }),
  )
}

app.listen(PORT, (error) => {
  if (error) {
    console.error(`Gateway gagal berjalan: ${error.message}`)
    process.exit(1)
  }
  console.log(`Gateway di http://localhost:${PORT}`)
})

export default app