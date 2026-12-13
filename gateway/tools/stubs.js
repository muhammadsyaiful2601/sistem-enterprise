import express from 'express'
import chaos from './chaos.js'

const productApp = express()
productApp.use(express.json())
productApp.use(chaos)
productApp.get('/health', (req, res) => res.json({ status: 'ok', service: 'product-stub' }))
productApp.get('/products', (req, res) => res.json({
  data: [
    { id: 1, name: 'Produk Mock 1', price: 10000, stock: 10 },
    { id: 2, name: 'Produk Mock 2', price: 20000, stock: 5 },
  ],
}))
productApp.listen(Number(process.env.PRODUCT_STUB_PORT || 3100), '0.0.0.0', () => {
  console.log('[stub] Product mock aktif di http://localhost:3100')
})

const reviewApp = express()
reviewApp.use(express.json())
reviewApp.use(chaos)
reviewApp.get('/health', (req, res) => res.json({ status: 'ok', service: 'review-stub' }))
reviewApp.get('/reviews/product/:id', (req, res) => res.json({
  data: {
    summary: {
      averageRating: 4.5,
      totalReviews: 2,
    },
  },
}))
reviewApp.listen(Number(process.env.REVIEW_STUB_PORT || 3102), '0.0.0.0', () => {
  console.log('[stub] Review mock aktif di http://localhost:3102')
})
