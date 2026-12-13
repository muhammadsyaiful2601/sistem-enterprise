const ALLOWED_MODES = new Set(['latency', 'error', 'drop']);
const MAX_DELAY_MS = 30000;

function chaosMiddleware(req, res, next) {
    if (process.env.CHAOS_ENABLED !== 'true') {
        return next();
    }

    const mode = String(
        req.get('x-chaos-mode') || req.query.chaos || process.env.CHAOS_MODE || ''
    ).toLowerCase();

    if (!ALLOWED_MODES.has(mode)) {
        return next();
    }

    console.warn(`[chaos] Mode ${mode} diaktifkan untuk ${req.method} ${req.originalUrl}`);

    if (mode === 'latency') {
        const requestedDelay = Number(req.get('x-chaos-delay-ms') || process.env.CHAOS_LATENCY_MS || 5000);
        const delay = Number.isFinite(requestedDelay)
            ? Math.min(Math.max(Math.floor(requestedDelay), 0), MAX_DELAY_MS)
            : 5000;

        console.warn(`[chaos] Menunda respons Product Service selama ${delay} ms`);
        return setTimeout(next, delay);
    }

    if (mode === 'error') {
        const requestedStatus = Number(req.get('x-chaos-status') || process.env.CHAOS_STATUS || 503);
        const status = [500, 503].includes(requestedStatus) ? requestedStatus : 503;

        console.warn(`[chaos] Mengembalikan HTTP ${status} dari Product Service`);
        return res.status(status).json({ message: 'Gangguan chaos terkontrol pada Product Service' });
    }

    console.warn('[chaos] Memutus koneksi request Product Service');
    res.destroy();
}

module.exports = chaosMiddleware;
