import express from 'express'

const router = express.Router()

router.use((req, res, next) => {
  const mode = String(req.get('x-chaos-mode') || req.query.chaos || '').toLowerCase()
  if (!['latency', 'error', 'drop'].includes(mode)) return next()

  console.warn(`[stub-chaos] ${mode} untuk ${req.method} ${req.originalUrl}`)

  if (mode === 'latency') {
    const delay = Math.min(
      Math.max(Number(req.get('x-chaos-delay-ms') || req.query.delay || 5000), 0),
      30000,
    )
    console.warn(`[stub-chaos] menunda respons ${delay} ms`)
    return setTimeout(next, delay)
  }

  if (mode === 'error') {
    const status = [500, 503].includes(
      Number(req.get('x-chaos-status') || req.query.status),
    ) ? Number(req.get('x-chaos-status') || req.query.status) : 503
    console.warn(`[stub-chaos] mengembalikan HTTP ${status}`)
    return res.status(status).json({
      message: 'Gangguan chaos terkontrol pada mock service',
    })
  }

  console.warn('[stub-chaos] memutus koneksi stub')
  req.socket.destroy()
})

export default router
