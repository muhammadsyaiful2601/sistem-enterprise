// test/observability.test.js
// Uji observability untuk gateway. Isinya mengikuti Bab 3 sampai Bab 7 panduan
// Observability: logger, context/request ID, metrics, hook resilience, monitor,
// dan gateway sungguhan dengan service palsu yang merekam request yang diterimanya.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { requestContext, getContext, propagationHeaders } from '../context.js'
import { CircuitOpenError } from '../failures.js'
import { createLogger, sanitize } from '../logger.js'
import { createRegistry, metrics, quantile, routeLabel, stats } from '../metrics.js'
import { createBreaker, retry } from '../resilience.js'
import { evaluate, format, windowOf } from '../tools/monitor.js'

const gatewayDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(check, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const result = await check()
    if (result) return result
    if (Date.now() > deadline) throw new Error('kondisi yang ditunggu tidak terpenuhi')
    await sleep(10)
  }
}

const approx = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`)

function parseMetrics(text) {
  const samples = []
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const match = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})? ([^\s]+)$/.exec(line)
    if (!match) throw new Error(`Baris metrics tidak dikenal: ${line}`)
    const labels = {}
    if (match[2]) {
      const pattern = /(?:^|,)([a-zA-Z_][a-zA-Z0-9_]*)="((?:\\.|[^"\\])*)"/g
      let end = 0
      let found
      while ((found = pattern.exec(match[2]))) {
        labels[found[1]] = found[2].replace(/\\(["\\n])/g, (_, char) => (char === 'n' ? '\n' : char))
        end = pattern.lastIndex
      }
      if (end !== match[2].length) throw new Error(`Label metrics tidak dikenal: ${match[2]}`)
    }
    const value = Number(match[3])
    if (Number.isNaN(value)) throw new Error(`Nilai metrics tidak dikenal: ${line}`)
    samples.push({ name: match[1], labels, value })
  }
  return { samples }
}

const findSample = (parsed, name, labels) =>
  parsed.samples.find(
    (sample) =>
      sample.name === name && Object.entries(labels).every(([key, value]) => sample.labels[key] === value),
  )

describe('logger', () => {
  const capture = (level = 'debug', base = { service: 'gateway' }) => {
    const lines = []
    const logger = createLogger(base, { level, write: (line) => lines.push(line) })
    return { lines, logger }
  }

  it('menulis satu baris JSON dengan field dasar yang benar', () => {
    const { lines, logger } = capture()
    logger.info('request selesai', { method: 'GET', status: 200 })
    assert.equal(lines.length, 1)
    assert.ok(!lines[0].includes('\n'))
    const entry = JSON.parse(lines[0])
    assert.deepEqual(Object.keys(entry).slice(0, 3), ['time', 'level', 'msg'])
    assert.equal(entry.level, 'info')
    assert.equal(entry.msg, 'request selesai')
    assert.equal(entry.service, 'gateway')
    assert.equal(entry.method, 'GET')
    assert.equal(entry.status, 200)
    assert.ok(!Number.isNaN(Date.parse(entry.time)))
  })

  it('tidak menulis level di bawah batas', () => {
    const { lines, logger } = capture('warn')
    logger.debug('tidak tampil')
    logger.info('tidak tampil')
    logger.warn('tampil warn')
    logger.error('tampil error')
    assert.deepEqual(lines.map((line) => JSON.parse(line).level), ['warn', 'error'])

    const defaults = capture('info')
    defaults.logger.debug('tidak tampil')
    defaults.logger.info('tampil')
    assert.deepEqual(defaults.lines.map((line) => JSON.parse(line).msg), ['tampil'])
  })

  it('menyembunyikan field rahasia di tingkat pertama', () => {
    const details = sanitize({
      password: 'rahasia123',
      token: 'jwt-token',
      authorization: 'Bearer x',
      cookie: 'sid=1',
      secret: 'kunci',
      apiKey: 'a',
      api_key: 'b',
      Authorization: 'Bearer y',
      userId: 1,
    })
    for (const name of ['password', 'token', 'authorization', 'cookie', 'secret', 'apiKey', 'api_key', 'Authorization']) {
      assert.equal(details[name], '[disembunyikan]', name)
    }
    assert.equal(details.userId, 1)

    const { lines, logger } = capture('info')
    logger.info('login', { username: 'budi', password: 'rahasia123' })
    assert.ok(!lines[0].includes('rahasia123'))
    assert.equal(JSON.parse(lines[0]).password, '[disembunyikan]')
  })

  it('mengubah Error menjadi name, message, dan code', () => {
    const error = Object.assign(new Error('service mati'), { code: 'ECONNREFUSED' })
    const { lines, logger } = capture('debug')
    logger.error('gagal memanggil service', { error })
    const entry = JSON.parse(lines[0])
    assert.deepEqual(entry.error, { name: 'Error', message: 'service mati', code: 'ECONNREFUSED' })
  })

  it('child mewarisi field dan field pemanggil menang atas field tetap', () => {
    const { lines, logger } = capture('info')
    const child = logger.child({ modul: 'auth' })
    child.info('login berhasil', { service: 'auth-service', userId: 1 })
    child.debug('tidak tampil')
    assert.equal(lines.length, 1)
    const entry = JSON.parse(lines[0])
    assert.equal(entry.service, 'auth-service')
    assert.equal(entry.modul, 'auth')
    assert.equal(entry.userId, 1)
  })

  it('menyertakan requestId dari konteks dan field pemanggil menang', () => {
    const { lines, logger } = capture('info')
    const req = { get: (name) => (name === 'x-request-id' ? 'konteks-0001' : undefined) }
    const res = { set: () => {} }
    requestContext(req, res, () => {
      logger.info('dalam konteks')
      logger.info('ditimpa pemanggil', { requestId: 'pemanggil-0002' })
    })
    assert.equal(lines.length, 2)
    assert.equal(JSON.parse(lines[0]).requestId, 'konteks-0001')
    assert.equal(JSON.parse(lines[1]).requestId, 'pemanggil-0002')
  })
})

function runRequestContext(incoming, next) {
  const req = { get: (name) => (name === 'x-request-id' ? incoming : undefined) }
  const responseHeaders = {}
  const res = { set: (name, value) => { responseHeaders[name] = value } }
  requestContext(req, res, () => next(req, responseHeaders))
  return { req, responseHeaders }
}

describe('context dan request ID', () => {
  it('memakai X-Request-Id dari client kalau bentuknya wajar', () => {
    let seen = null
    const { req, responseHeaders } = runRequestContext('pesanan-gagal-0042', (request) => {
      seen = { id: request.id, context: getContext(), propagation: propagationHeaders() }
    })
    assert.equal(req.id, 'pesanan-gagal-0042')
    assert.equal(responseHeaders['X-Request-Id'], 'pesanan-gagal-0042')
    assert.equal(seen.id, 'pesanan-gagal-0042')
    assert.deepEqual(seen.context, { requestId: 'pesanan-gagal-0042' })
    assert.deepEqual(seen.propagation, { 'X-Request-Id': 'pesanan-gagal-0042' })
  })

  it('mengganti ID yang tidak wajar atau tidak ada dengan UUID', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    for (const incoming of [undefined, '', 'pendek', 'id dengan spasi', 'id\npalsu', 'a'.repeat(65), 'tanda$aneh']) {
      let seen = null
      const { req, responseHeaders } = runRequestContext(incoming, (request) => { seen = request.id })
      assert.match(req.id, uuid)
      assert.equal(responseHeaders['X-Request-Id'], req.id)
      assert.equal(seen, req.id)
      assert.notEqual(req.id, incoming)
    }
  })

  it('ID tetap terbaca setelah await dan operasi async lain', async () => {
    const result = await new Promise((resolve) => {
      runRequestContext('uji-await-0001', async () => {
        const before = getContext().requestId
        await new Promise((done) => setTimeout(done, 5))
        const afterTimeout = getContext().requestId
        await Promise.resolve()
        resolve({ before, afterTimeout, headers: propagationHeaders() })
      })
    })
    assert.deepEqual(result, {
      before: 'uji-await-0001',
      afterTimeout: 'uji-await-0001',
      headers: { 'X-Request-Id': 'uji-await-0001' },
    })
  })

  it('dua request bersamaan tidak saling tertukar ID-nya', async () => {
    const run = (id, delay) =>
      new Promise((resolve) => {
        runRequestContext(id, async () => {
          const first = getContext().requestId
          await new Promise((done) => setTimeout(done, delay))
          const second = getContext().requestId
          await new Promise((done) => setTimeout(done, 5))
          resolve({ id, first, second, headers: propagationHeaders() })
        })
      })
    const [a, b] = await Promise.all([run('request-satu-0001', 20), run('request-dua-00002', 5)])
    assert.deepEqual(
      { id: a.id, first: a.first, second: a.second, headers: a.headers },
      { id: 'request-satu-0001', first: 'request-satu-0001', second: 'request-satu-0001', headers: { 'X-Request-Id': 'request-satu-0001' } },
    )
    assert.deepEqual(
      { id: b.id, first: b.first, second: b.second, headers: b.headers },
      { id: 'request-dua-00002', first: 'request-dua-00002', second: 'request-dua-00002', headers: { 'X-Request-Id': 'request-dua-00002' } },
    )
  })

  it('di luar request konteks kosong dan tidak ada header yang diteruskan', async () => {
    assert.deepEqual(getContext(), {})
    assert.deepEqual(propagationHeaders(), {})
    await new Promise((resolve) => {
      runRequestContext('sekali-lewat-001', async () => {
        await new Promise((done) => setTimeout(done, 5))
        resolve()
      })
    })
    assert.deepEqual(getContext(), {})
    assert.deepEqual(propagationHeaders(), {})
  })
})

describe('metrics', () => {
  it('counter menghitung per label dan tidak terpengaruh urutan label', () => {
    const registry = createRegistry()
    const counter = registry.counter('uji_total', 'Contoh counter.')
    counter.inc({ b: '2', a: '1' })
    counter.inc({ a: '1', b: '2' })
    counter.inc({ a: '2', b: '2' }, 5)
    const entries = counter.entries()
    assert.equal(entries.length, 2)
    const first = entries.find((entry) => entry.labels.a === '1')
    assert.equal(first.value, 2)
    assert.deepEqual(first.labels, { b: '2', a: '1' })
    assert.equal(entries.find((entry) => entry.labels.a === '2').value, 5)
    assert.ok(counter.lines().includes('uji_total{b="2",a="1"} 2'))
  })

  it('gauge bisa naik, turun, di-set, dan dihitung saat dibaca', () => {
    const registry = createRegistry()
    const gauge = registry.gauge('uji_gauge', 'Contoh gauge.')
    gauge.inc(2)
    gauge.inc()
    gauge.dec(1)
    assert.equal(gauge.entries()[0].value, 2)
    gauge.set(9)
    assert.equal(gauge.lines()[0], 'uji_gauge 9')

    let calls = 0
    const collected = registry.gauge('uji_dinamis', 'Gauge dinamis.', () => {
      calls++
      return [{ labels: { unit: 'uji' }, value: calls }]
    })
    assert.equal(collected.entries()[0].value, 1)
    assert.equal(collected.entries()[0].value, 2)
    assert.equal(calls, 2)
    assert.equal(collected.lines()[0], 'uji_dinamis{unit="uji"} 3')
  })

  it('histogram menyimpan bucket kumulatif dan +Inf sama dengan count', () => {
    const registry = createRegistry()
    const histogram = registry.histogram('uji_lama_seconds', 'Contoh histogram.', [0.1, 0.5, 1])
    histogram.observe({ route: '/a' }, 0.05)
    histogram.observe({ route: '/a' }, 0.2)
    histogram.observe({ route: '/a' }, 1) // tepat di batas atas bucket
    histogram.observe({ route: '/a' }, 2)
    histogram.observe({ route: '/b' }, 0.3)
    const [a, b] = histogram.entries()
    assert.deepEqual(a.buckets, [
      { le: 0.1, count: 1 },
      { le: 0.5, count: 2 },
      { le: 1, count: 3 },
      { le: Infinity, count: 4 },
    ])
    assert.equal(a.count, 4)
    approx(a.sum, 3.25)
    assert.deepEqual(b.buckets.map((bucket) => bucket.count), [0, 1, 1, 1])
    const lines = histogram.lines()
    assert.ok(lines.includes('uji_lama_seconds_bucket{route="/a",le="0.1"} 1'))
    assert.ok(lines.includes('uji_lama_seconds_bucket{route="/a",le="+Inf"} 4'))
    assert.ok(lines.includes('uji_lama_seconds_count{route="/a"} 4'))
    assert.ok(lines.some((line) => line.startsWith('uji_lama_seconds_sum{route="/a"} 3.25')))
  })

  it('nilai label di-escape di teks metrics', () => {
    const registry = createRegistry()
    const counter = registry.counter('uji_escape', 'Uji escape.')
    counter.inc({ route: 'a"b\\c\nd' })
    const text = registry.render()
    assert.ok(text.includes('uji_escape{route="a\\"b\\\\c\\nd"} 1'))
    assert.equal(text.split('\n').filter((line) => line && !line.startsWith('#')).length, 1)
  })

  it('render menulis HELP, TYPE, dan baris deret dalam format Prometheus', () => {
    const registry = createRegistry()
    registry.counter('uji_counter_total', 'Penghitung uji.').inc()
    registry.gauge('uji_gauge', 'Gauge uji.').set(7)
    registry.histogram('uji_hist_seconds', 'Histogram uji.', [0.5]).observe({}, 0.1)
    const text = registry.render()
    assert.ok(
      text.includes('# HELP uji_counter_total Penghitung uji.\n# TYPE uji_counter_total counter\nuji_counter_total 1'),
    )
    assert.ok(text.includes('# TYPE uji_gauge gauge\nuji_gauge 7'))
    assert.ok(text.includes('# TYPE uji_hist_seconds histogram\nuji_hist_seconds_bucket{le="0.5"} 1'))
    assert.ok(text.includes('uji_hist_seconds_bucket{le="+Inf"} 1'))
    assert.ok(text.endsWith('\n'))
  })

  it('quantile cocok dengan perhitungan tangan dan menangani batas', () => {
    const registry = createRegistry()
    const histogram = registry.histogram('uji_q', 'Uji quantile.', [0.1, 0.5, 1])
    for (const value of [0.05, 0.05, 0.2, 0.2, 0.9]) histogram.observe({}, value)
    const [{ buckets }] = histogram.entries()
    approx(quantile(0.5, buckets), 0.2)
    approx(quantile(0.95, buckets), 0.875)
    assert.equal(quantile(0.95, []), null)
    assert.equal(
      quantile(0.95, [
        { le: 0.1, count: 0 },
        { le: Infinity, count: 0 },
      ]),
      null,
    )
    assert.equal(
      quantile(0.95, [
        { le: 0.1, count: 0 },
        { le: Infinity, count: 1 },
      ]),
      0.1,
    )
  })

  it('routeLabel membatasi label route dan stats merangkum semuanya', () => {
    assert.equal(routeLabel('/products/123'), '/products/:id')
    assert.equal(routeLabel('/products'), '/products')
    assert.equal(routeLabel('/reviews/product/42'), '/reviews/product/:id')
    assert.equal(routeLabel('/orders/12/pay'), '/orders/:id/pay')
    assert.equal(routeLabel('/orders/user/3'), '/orders/user/:id')
    assert.equal(routeLabel('/carts/items/9'), '/carts/items/:id')
    assert.equal(routeLabel('/acak-123'), 'other')
    assert.equal(routeLabel('/products/abc'), 'other')

    // Global metrics milik proses uji ini belum dipakai request sungguhan.
    metrics.inflight.inc()
    metrics.requests.inc({ method: 'GET', route: '/catalog', status: 200 }, 2)
    metrics.requests.inc({ method: 'GET', route: '/products/:id', status: 200 })
    metrics.requests.inc({ method: 'GET', route: '/products/:id', status: 503 })
    metrics.duration.observe({ route: '/catalog' }, 0.03)
    metrics.duration.observe({ route: '/catalog' }, 0.03)
    metrics.duration.observe({ route: '/products/:id' }, 0.02)
    metrics.duration.observe({ route: '/products/:id' }, 0.02)
    metrics.upstreamCalls.inc({ upstream: 'product-service', outcome: 'ok' }, 2)
    metrics.retries.inc({ upstream: 'product-service' })
    metrics.inflight.dec()

    const summary = stats()
    assert.equal(summary.requests.total, 4)
    assert.equal(summary.requests.serverErrors, 1)
    assert.equal(summary.inflight, 0)
    assert.equal(typeof summary.uptimeSeconds, 'number')
    assert.equal(summary.latency.buckets.at(-1).le, '+Inf')
    assert.equal(summary.latency.buckets.at(-1).count, 4)
    assert.equal(typeof summary.latency.p50Ms, 'number')
    assert.equal(typeof summary.latency.p95Ms, 'number')
    const catalog = summary.routes.find((row) => row.route === '/catalog')
    assert.deepEqual({ requests: catalog.requests, serverErrors: catalog.serverErrors }, { requests: 2, serverErrors: 0 })
    assert.equal(typeof catalog.p95Ms, 'number')
    const products = summary.routes.find((row) => row.route === '/products/:id')
    assert.deepEqual({ requests: products.requests, serverErrors: products.serverErrors }, { requests: 2, serverErrors: 1 })
    assert.equal(typeof products.p95Ms, 'number')
    const product = summary.upstreams.find((row) => row.name === 'product-service')
    assert.deepEqual(
      { ok: product.ok, error: product.error, rejected: product.rejected, retries: product.retries },
      { ok: 2, error: 0, rejected: 0, retries: 1 },
    )
  })
})

describe('hook resilience', () => {
  it('onRetry dipanggil dengan attempt, delayMs, dan error yang memicu', async () => {
    const error = new Error('sementara')
    const events = []
    const waits = []
    const attempts = []
    const result = await retry(
      async ({ attempt, remainingMs }) => {
        attempts.push({ attempt, remainingMs })
        if (attempt < 2) throw error
        return 'berhasil'
      },
      {
        retries: 2,
        baseMs: 100,
        capMs: 1000,
        budgetMs: 1000,
        random: () => 0.5,
        wait: async (ms) => { waits.push(ms) },
        now: () => 0,
        onRetry: (event) => events.push(event),
      },
    )
    assert.equal(result, 'berhasil')
    assert.deepEqual(attempts, [
      { attempt: 0, remainingMs: 1000 },
      { attempt: 1, remainingMs: 1000 },
      { attempt: 2, remainingMs: 1000 },
    ])
    assert.deepEqual(waits, [50, 100])
    assert.deepEqual(
      events.map((event) => ({ attempt: event.attempt, delayMs: event.delayMs })),
      [
        { attempt: 1, delayMs: 50 },
        { attempt: 2, delayMs: 100 },
      ],
    )
    assert.ok(events.every((event) => event.error === error))
  })

  it('onRetry tidak dipanggil kalau retries habis atau shouldRetry menolak', async () => {
    const error = new Error('tetap gagal')
    const events = []
    let waits = 0
    await assert.rejects(
      retry(
        async () => { throw error },
        {
          retries: 1,
          baseMs: 10,
          capMs: 100,
          random: () => 0.5,
          wait: async () => { waits++ },
          onRetry: (event) => events.push(event),
        },
      ),
      (thrown) => thrown === error,
    )
    assert.equal(events.length, 1)
    assert.equal(events[0].attempt, 1)
    assert.equal(waits, 1)

    const rejectedEvents = []
    await assert.rejects(
      retry(
        async () => { throw error },
        {
          retries: 3,
          baseMs: 10,
          capMs: 100,
          shouldRetry: () => false,
          random: () => 0.5,
          wait: async () => {},
          onRetry: (event) => rejectedEvents.push(event),
        },
      ),
      (thrown) => thrown === error,
    )
    assert.equal(rejectedEvents.length, 0)
  })

  it('Retry-After dihormati dan sisa anggaran menghentikan pengulangan', async () => {
    const limited = Object.assign(new Error('terlalu banyak'), { retryAfterMs: 300 })
    const events = []
    const waits = []
    await assert.rejects(
      retry(
        async () => { throw limited },
        {
          retries: 1,
          baseMs: 100,
          capMs: 1000,
          budgetMs: 2000,
          random: () => 0.5,
          wait: async (ms) => { waits.push(ms) },
          now: () => 0,
          onRetry: (event) => events.push(event),
        },
      ),
      (thrown) => thrown === limited,
    )
    assert.deepEqual(waits, [300])
    assert.equal(events.length, 1)
    assert.equal(events[0].delayMs, 300)

    const error = new Error('lambat')
    let now = 0
    let calls = 0
    const budgetEvents = []
    const budgetWaits = []
    await assert.rejects(
      retry(
        async () => {
          calls++
          throw error
        },
        {
          retries: 5,
          baseMs: 100,
          capMs: 1000,
          budgetMs: 150,
          random: () => 0.999,
          wait: async (ms) => {
            budgetWaits.push(ms)
            now += ms
          },
          now: () => now,
          onRetry: (event) => budgetEvents.push(event),
        },
      ),
      (thrown) => thrown === error,
    )
    assert.equal(calls, 2)
    assert.deepEqual(budgetWaits, [99])
    assert.deepEqual(budgetEvents.map((event) => ({ attempt: event.attempt, delayMs: event.delayMs })), [
      { attempt: 1, delayMs: 99 },
    ])
  })

  it('onStateChange dipanggil pada setiap perpindahan keadaan breaker', async () => {
    let now = 0
    const transitions = []
    let breaker
    breaker = createBreaker({
      name: 'uji-service',
      failureThreshold: 2,
      resetMs: 100,
      now: () => now,
      onStateChange: (event) => transitions.push({ ...event, stateInHook: breaker.snapshot().state }),
    })
    const fail = async () => { throw new Error('gagal') }
    await assert.rejects(breaker.execute(fail))
    assert.equal(breaker.snapshot().state, 'closed')
    await assert.rejects(breaker.execute(fail))
    assert.equal(breaker.snapshot().state, 'open')
    assert.equal(breaker.snapshot().failures, 2)
    assert.equal(breaker.snapshot().retryAfterMs, 100)
    assert.deepEqual(transitions, [{ name: 'uji-service', from: 'closed', to: 'open', stateInHook: 'open' }])

    await assert.rejects(breaker.execute(async () => 'tidak jalan'), (error) => error instanceof CircuitOpenError)
    assert.equal(transitions.length, 1)

    now = 100
    assert.equal(await breaker.execute(async () => 'pulih'), 'pulih')
    assert.equal(breaker.snapshot().state, 'closed')
    assert.deepEqual(transitions.map((event) => `${event.from}->${event.to}`), [
      'closed->open',
      'open->half-open',
      'half-open->closed',
    ])
    assert.ok(transitions.slice(1).every((event) => event.stateInHook === event.to))

    await breaker.execute(async () => 'sudah closed')
    assert.equal(transitions.length, 3)
  })

  it('half-open hanya mengizinkan satu percobaan, kegagalan membuka lagi, dan recordSuccess saat open diabaikan', async () => {
    let now = 0
    const transitions = []
    const breaker = createBreaker({
      name: 'uji-service',
      failureThreshold: 1,
      resetMs: 200,
      now: () => now,
      onStateChange: (event) => transitions.push(`${event.from}->${event.to}`),
    })
    breaker.recordFailure()
    assert.equal(breaker.snapshot().state, 'open')
    await assert.rejects(
      breaker.execute(async () => 'x'),
      (error) => error instanceof CircuitOpenError && error.service === 'uji-service' && error.retryAfterMs === 200,
    )
    breaker.recordSuccess() // jawaban terlambat tidak boleh menutup breaker yang terbuka
    assert.equal(breaker.snapshot().state, 'open')

    now = 200
    assert.equal(breaker.tryAcquire(), true) // open -> half-open, percobaan diizinkan
    assert.equal(breaker.snapshot().state, 'half-open')
    assert.equal(breaker.tryAcquire(), false) // percobaan lain ditolak selama yang pertama berjalan
    breaker.release()
    assert.equal(breaker.tryAcquire(), true)
    breaker.recordFailure() // kegagalan di half-open langsung membuka lagi
    assert.equal(breaker.snapshot().state, 'open')
    assert.equal(breaker.snapshot().retryAfterMs, 200)

    now = 400
    assert.equal(breaker.tryAcquire(), true)
    breaker.recordSuccess()
    assert.equal(breaker.snapshot().state, 'closed')
    assert.equal(breaker.snapshot().failures, 0)
    assert.deepEqual(transitions, [
      'closed->open',
      'open->half-open',
      'half-open->open',
      'open->half-open',
      'half-open->closed',
    ])
  })
})

const RAW_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]

const slow = (count, seconds) => Array.from({ length: count }, () => seconds)

function statsOf(durations, serverErrors = 0) {
  const counts = new Array(RAW_BUCKETS.length + 1).fill(0)
  for (const value of durations) {
    const index = RAW_BUCKETS.findIndex((limit) => value <= limit)
    counts[index === -1 ? RAW_BUCKETS.length : index]++
  }
  let running = 0
  const buckets = [...RAW_BUCKETS, Infinity].map((limit, index) => ({
    le: limit === Infinity ? '+Inf' : limit,
    count: (running += counts[index]),
  }))
  return {
    uptimeSeconds: 100,
    inflight: 0,
    requests: { total: durations.length, serverErrors },
    latency: { p50Ms: 0, p95Ms: 0, buckets },
    routes: [],
    upstreams: [],
  }
}

function readingWith({ gateway = {}, services, window } = {}) {
  return {
    time: new Date(),
    gateway: {
      up: true,
      stats: statsOf([], 0),
      circuits: [{ name: 'product-service', state: 'closed', failures: 0, retryAfterMs: 0 }],
      ...gateway,
    },
    services: services ?? [{ name: 'product-service', up: true, ms: 2 }],
    window: { requests: 0, serverErrors: 0, perSecond: null, errorRate: 0, p95Ms: null, ...window },
  }
}

describe('monitor', () => {
  it('dengan pembacaan sebelumnya, hanya menghitung selisihnya', () => {
    const before = statsOf(slow(100, 0.03), 0)
    const after = statsOf([...slow(100, 0.03), ...slow(10, 0.8)], 4)
    const window = windowOf(before, after, 5)
    assert.equal(window.requests, 10)
    assert.equal(window.serverErrors, 4)
    assert.equal(window.perSecond, 2)
    assert.ok(window.p95Ms > 500, `p95 ${window.p95Ms}`)
    approx(window.errorRate, 0.4)
  })

  it('tanpa pembacaan sebelumnya memakai angka sejak awal', () => {
    const current = statsOf([...slow(3, 0.02), ...slow(2, 0.8)], 2)
    const window = windowOf(null, current, 5)
    assert.equal(window.requests, 5)
    assert.equal(window.serverErrors, 2)
    assert.equal(window.perSecond, null)
    approx(window.errorRate, 0.4)
    assert.ok(window.p95Ms >= 500)
    const empty = windowOf(null, statsOf([], 0), 5)
    assert.equal(empty.requests, 0)
    assert.equal(empty.errorRate, 0)
    assert.equal(empty.p95Ms, null)
  })

  it('mengenali restart gateway dari jumlah request yang mengecil', () => {
    const previous = statsOf(slow(100, 0.03), 5)
    const current = statsOf([...slow(2, 0.02), ...slow(3, 0.8)], 1)
    const window = windowOf(previous, current, 5)
    assert.equal(window.requests, 5)
    assert.equal(window.serverErrors, 1)
    assert.equal(window.perSecond, null)
    approx(window.errorRate, 0.2)
    assert.ok(window.p95Ms > 500, `p95 ${window.p95Ms}`)
  })

  it('gateway sehat tidak memberi peringatan dan gateway mati memberi satu peringatan', () => {
    assert.deepEqual(evaluate(readingWith()), [])
    const down = readingWith({ gateway: { up: false, stats: null, circuits: [] } })
    assert.deepEqual(evaluate(down), ['gateway tidak bisa dihubungi atau menolak akun pemantau'])
  })

  it('memberi peringatan untuk service yang tidak menjawab /health dan breaker yang tidak closed', () => {
    const reading = readingWith({
      gateway: {
        circuits: [
          { name: 'review-service', state: 'open', failures: 5, retryAfterMs: 8000 },
          { name: 'cart-service', state: 'half-open', failures: 0, retryAfterMs: 0 },
        ],
      },
      services: [
        { name: 'product-service', up: true, ms: 5 },
        { name: 'review-service', up: false, ms: null },
      ],
    })
    const warnings = evaluate(reading)
    assert.deepEqual(warnings, [
      'review-service tidak menjawab /health',
      'circuit breaker review-service sedang open',
      'circuit breaker cart-service sedang half-open',
    ])
  })

  it('peringatan 5xx dan p95 mengikuti batas dan jumlah minimal request', () => {
    const belowMinimum = readingWith({ window: { requests: 9, serverErrors: 9, errorRate: 1 } })
    assert.deepEqual(evaluate(belowMinimum), [])

    const atBoundary = readingWith({ window: { requests: 20, serverErrors: 1, errorRate: 0.05, p95Ms: 1000 } })
    assert.deepEqual(evaluate(atBoundary), [])

    const above = readingWith({ window: { requests: 100, serverErrors: 12, errorRate: 0.12, p95Ms: 1500 } })
    assert.deepEqual(evaluate(above), [
      '12.0% request berakhir 5xx (batas 5%)',
      'p95 1500 ms (batas 1000 ms)',
    ])
  })

  it('format menampilkan ringkasan, tabel service, dan peringatan', () => {
    const healthy = readingWith({
      gateway: {
        stats: { ...statsOf([], 0), uptimeSeconds: 5 },
        circuits: [{ name: 'product-service', state: 'closed', failures: 0, retryAfterMs: 0 }],
      },
      services: [{ name: 'product-service', up: true, ms: 5 }],
      window: { requests: 49, serverErrors: 0, perSecond: 16.3, errorRate: 0, p95Ms: 20 },
    })
    const text = format(healthy)
    assert.ok(text.includes('gateway: up | request 49 (16.3/detik) | 5xx 0.0% | p95 20 ms | diproses 0 | jalan 5 d'))
    assert.ok(text.includes('SERVICE'))
    assert.ok(text.includes('/HEALTH'))
    assert.ok(text.includes('BREAKER'))
    assert.ok(text.includes('product-service'))
    assert.ok(text.includes('up (5 ms)'))
    assert.ok(text.includes('closed'))
    assert.ok(text.includes('Tidak ada peringatan.'))

    const problems = readingWith({
      gateway: {
        stats: { ...statsOf([], 0), uptimeSeconds: 125 },
        circuits: [{ name: 'review-service', state: 'open', failures: 5, retryAfterMs: 8000 }],
      },
      services: [
        { name: 'product-service', up: true, ms: 2 },
        { name: 'review-service', up: false, ms: null },
      ],
      window: { requests: 20, serverErrors: 4, perSecond: null, errorRate: 0.2, p95Ms: 10 },
    })
    const trouble = format(problems)
    assert.ok(trouble.includes('jalan 2 m 5 d'))
    assert.ok(trouble.includes('tidak menjawab'))
    assert.ok(trouble.includes('5 (coba lagi 8 d)'))
    assert.ok(trouble.includes('PERINGATAN'))
    assert.ok(trouble.includes('- review-service tidak menjawab /health'))
    assert.ok(trouble.includes('- circuit breaker review-service sedang open'))
    assert.ok(trouble.includes('- 20.0% request berakhir 5xx (batas 5%)'))

    const unreachable = format(
      readingWith({
        gateway: { up: false, stats: null, circuits: [] },
        services: [],
      }),
    )
    assert.ok(unreachable.includes('gateway: TIDAK BISA DIHUBUNGI'))
    assert.ok(unreachable.includes('- gateway tidak bisa dihubungi atau menolak akun pemantau'))
  })
})

const PRODUCTS = [
  { id: 1, name: 'Kopi Arabika 250g', description: 'Kopi sangrai medium', price: '45000.00', stock: 30 },
  { id: 2, name: 'Teh Hijau 100g', description: 'Daun teh pilihan', price: '25000.00', stock: 12 },
  { id: 3, name: 'Gula Aren 500g', description: 'Gula aren cetak', price: '18000.00', stock: 50 },
]
const REVIEWS = {
  1: [
    { id: 'r1', product_id: 1, user_id: 1, rating: 5, comment: 'Wangi dan segar', created_at: '2026-11-01T08:00:00Z' },
    { id: 'r2', product_id: 1, user_id: 2, rating: 4, comment: 'Enak', created_at: '2026-11-02T08:00:00Z' },
  ],
  2: [{ id: 'r3', product_id: 2, user_id: 2, rating: 5, comment: '', created_at: '2026-11-03T08:00:00Z' }],
  3: [],
}

function productRespond(req, res, url, sendJson) {
  if (req.method !== 'GET') return sendJson(res, 405, { message: 'Method tidak didukung stub' })
  if (url.pathname === '/products') return sendJson(res, 200, { message: 'Berhasil', data: PRODUCTS })
  const found = /^\/products\/(\d+)$/.exec(url.pathname)
  if (!found) return sendJson(res, 404, { message: 'Rute tidak ditemukan' })
  const product = PRODUCTS.find((item) => item.id === Number(found[1]))
  return product
    ? sendJson(res, 200, { message: 'Berhasil', data: product })
    : sendJson(res, 404, { message: 'Produk tidak ditemukan' })
}

function reviewRespond(req, res, url, sendJson) {
  if (req.method !== 'GET') return sendJson(res, 405, { message: 'Method tidak didukung stub' })
  const found = /^\/reviews\/product\/(\d+)$/.exec(url.pathname)
  if (!found) return sendJson(res, 404, { message: 'Rute tidak ditemukan' })
  const list = REVIEWS[found[1]] ?? []
  const summary = {
    average_rating: list.length ? list.reduce((total, item) => total + item.rating, 0) / list.length : 0,
    total_reviews: list.length,
  }
  return sendJson(res, 200, { message: 'Berhasil', data: { summary, reviews: list } })
}

function createFakeService(name, respond) {
  const state = {
    seen: [],
    failPaths: new Map(),
    failFirst: new Map(),
    slowPaths: new Map(),
    dropPaths: new Set(),
    healthDown: false,
  }
  let server = null
  let port = 0

  function clearBehavior() {
    state.failPaths.clear()
    state.failFirst.clear()
    state.slowPaths.clear()
    state.dropPaths.clear()
    state.healthDown = false
  }

  const sendJson = (res, status, body) => {
    if (res.writableEnded || res.destroyed) return
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  async function handler(req, res) {
    const url = new URL(req.url, 'http://fake')
    const pathname = url.pathname
    state.seen.push({ url: req.url, requestId: req.headers['x-request-id'] })
    if (pathname === '/health') {
      if (state.healthDown) return sendJson(res, 503, { status: 'down', service: name })
      return sendJson(res, 200, { status: 'ok', service: name })
    }
    if (state.dropPaths.has(pathname)) {
      req.socket.destroy()
      return
    }
    if (state.slowPaths.has(pathname)) {
      await sleep(state.slowPaths.get(pathname))
      if (res.destroyed || res.writableEnded) return
    }
    const failFirst = state.failFirst.get(pathname)
    if (failFirst && failFirst.remaining > 0) {
      failFirst.remaining--
      return sendJson(res, failFirst.status, { message: 'Kegagalan buatan dari service palsu' })
    }
    if (state.failPaths.has(pathname)) {
      return sendJson(res, state.failPaths.get(pathname), { message: 'Kegagalan buatan dari service palsu' })
    }
    return respond(req, res, url, sendJson)
  }

  return {
    name,
    get url() {
      return `http://127.0.0.1:${port}`
    },
    get seen() {
      return state.seen
    },
    async start() {
      server = http.createServer((req, res) => {
        handler(req, res).catch(() => sendJson(res, 500, { message: 'Kesalahan service palsu' }))
      })
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      port = server.address().port
    },
    async stop() {
      if (!server) return
      const current = server
      server = null
      await new Promise((resolve) => {
        current.closeAllConnections()
        current.close(resolve)
      })
    },
    reset() {
      state.seen = []
      clearBehavior()
    },
    clearBehavior,
    setFail(pathname, status = 503) {
      state.failPaths.set(pathname, status)
    },
    setFailFirst(pathname, count, status = 503) {
      state.failFirst.set(pathname, { remaining: count, status })
    },
    setSlow(pathname, ms) {
      state.slowPaths.set(pathname, ms)
    },
    setDrop(pathname) {
      state.dropPaths.add(pathname)
    },
    setHealthDown(down = true) {
      state.healthDown = down
    },
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function runNode(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: gatewayDir, env: { ...process.env, ...env } })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, stdout, stderr }))
  })
}

describe('gateway sungguhan', () => {
  const services = {}
  let gatewayPort
  let gateway = null
  let gatewayLogs = []
  let rawOutput = ''
  let gatewayStderr = ''
  let tokens = new Map()

  before(async () => {
    services.product = createFakeService('product-service', productRespond)
    services.review = createFakeService('review-service', reviewRespond)
    services.cart = createFakeService('cart-service', (req, res, url, sendJson) => sendJson(200, { message: 'Berhasil', data: [] }))
    services.order = createFakeService('order-service', (req, res, url, sendJson) => sendJson(200, { message: 'Berhasil', data: [] }))
    await Promise.all(Object.values(services).map((service) => service.start()))
    gatewayPort = await freePort()
  })

  after(async () => {
    await Promise.all(Object.values(services).map((service) => service.stop()))
  })

  beforeEach(async () => {
    Object.values(services).forEach((service) => service.reset())
    await startGateway()
  })

  afterEach(async () => {
    await stopGateway()
  })

  function environment() {
    return {
      PORT: String(gatewayPort),
      JWT_SECRET: 'rahasia-khusus-untuk-pengujian-saja-1234567890',
      PRODUCT_URL: services.product.url,
      REVIEW_URL: services.review.url,
      CART_URL: services.cart.url,
      ORDER_URL: services.order.url,
      LOGIN_LIMIT: '1000',
      UPSTREAM_TIMEOUT_MS: '300',
      RETRY_BASE_MS: '20',
      RETRY_CAP_MS: '100',
      BREAKER_THRESHOLD: '3',
      BREAKER_RESET_MS: '600',
      PROXY_TIMEOUT_MS: '250',
      LOG_LEVEL: 'debug',
    }
  }

  async function startGateway() {
    gatewayLogs = []
    rawOutput = ''
    gatewayStderr = ''
    tokens = new Map()
    let buffer = ''
    gateway = spawn(process.execPath, ['index.js'], {
      cwd: gatewayDir,
      env: { ...process.env, ...environment() },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    gateway.stdout.setEncoding('utf8')
    gateway.stdout.on('data', (chunk) => {
      rawOutput += chunk
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (!line) continue
        try {
          gatewayLogs.push(JSON.parse(line))
        } catch {
          // baris non-JSON (misalnya peringatan Node) diabaikan
        }
      }
    })
    gateway.stderr.setEncoding('utf8')
    gateway.stderr.on('data', (chunk) => {
      rawOutput += chunk
      gatewayStderr += chunk
    })
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        const response = await fetch(`http://127.0.0.1:${gatewayPort}/health/stats`)
        await response.text()
        return
      } catch {
        await sleep(20)
      }
    }
    throw new Error(`gateway tidak siap: ${gatewayStderr}`)
  }

  async function stopGateway() {
    if (!gateway) return
    const child = gateway
    gateway = null
    if (child.exitCode !== null) return
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill()
    const finished = await Promise.race([exited.then(() => true), sleep(2000).then(() => false)])
    if (!finished) {
      child.kill('SIGKILL')
      await Promise.race([exited, sleep(500)])
    }
  }

  async function login(username, password = 'rahasia123') {
    const response = await fetch(`http://127.0.0.1:${gatewayPort}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    const body = await response.json()
    if (!response.ok) return undefined
    const token = body.data.token
    tokens.set(username, token)
    return token
  }

  async function tokenFor(username) {
    return tokens.get(username) ?? (await login(username))
  }

  async function api(pathname, { id, token, as: username, method = 'GET', body, headers = {} } = {}) {
    const requestHeaders = { ...headers }
    if (id !== undefined) requestHeaders['X-Request-Id'] = id
    const bearer = token ?? (username ? await tokenFor(username) : undefined)
    if (bearer) requestHeaders.Authorization = `Bearer ${bearer}`
    const init = { method, headers: requestHeaders }
    if (body !== undefined) {
      requestHeaders['Content-Type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    const response = await fetch(`http://127.0.0.1:${gatewayPort}${pathname}`, init)
    const text = await response.text()
    let json
    try {
      json = JSON.parse(text)
    } catch {
      // jawaban bukan JSON (misalnya /metrics)
    }
    return { status: response.status, headers: response.headers, text, json }
  }

  const logsOf = (id) => gatewayLogs.filter((entry) => entry.requestId === id)
  const logsWith = (msg) => gatewayLogs.filter((entry) => entry.msg === msg)

  it('ID dari client dikembalikan, dicatat di log, dan sampai ke service lewat proxy', async () => {
    const res = await api('/products/1', { id: 'uji-proxy-0001' })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('x-request-id'), 'uji-proxy-0001')
    assert.deepEqual(services.product.seen, [{ url: '/products/1', requestId: 'uji-proxy-0001' }])
    await waitFor(() => logsOf('uji-proxy-0001').some((entry) => entry.msg === 'request selesai'))
    const entries = logsOf('uji-proxy-0001')
    const access = entries.find((entry) => entry.msg === 'request selesai')
    assert.equal(access.path, '/products/1')
    assert.equal(access.status, 200)
    assert.equal(access.service, 'gateway')
    assert.equal(typeof access.ms, 'number')
  })

  it('membuat ID baru kalau tidak ada atau tidak wajar, lalu meneruskannya ke service', async () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    const first = await api('/products/2')
    assert.equal(first.status, 200)
    const firstId = first.headers.get('x-request-id')
    assert.match(firstId, uuid)
    assert.deepEqual(services.product.seen.at(-1), { url: '/products/2', requestId: firstId })

    const second = await api('/products/3', { id: 'id tidak wajar!' })
    assert.equal(second.status, 200)
    const secondId = second.headers.get('x-request-id')
    assert.match(secondId, uuid)
    assert.notEqual(secondId, 'id tidak wajar!')
    assert.notEqual(secondId, firstId)
    assert.deepEqual(services.product.seen.at(-1), { url: '/products/3', requestId: secondId })
    await waitFor(() => logsOf(secondId).length > 0)
    assert.ok(!rawOutput.includes('id tidak wajar!'))
  })

  it('log tidak memuat password maupun token', async () => {
    const wrong = await login('budi', 'password-yang-salah-123')
    assert.equal(wrong, undefined)
    const token = await login('budi')
    await api('/auth/me', { as: 'budi' })
    await sleep(60)
    assert.ok(gatewayLogs.some((entry) => entry.msg === 'login gagal'))
    assert.ok(gatewayLogs.some((entry) => entry.msg === 'login berhasil' && entry.userId === 1))
    assert.ok(!rawOutput.includes('rahasia123'))
    assert.ok(!rawOutput.includes('password-yang-salah-123'))
    assert.ok(!rawOutput.includes(token))
  })

  it('endpoint pemantauan hanya untuk admin dan /health/stats berisi ringkasan', async () => {
    assert.equal((await api('/products/1')).status, 200)
    assert.equal((await api('/catalog')).status, 200)
    const adminToken = await login('admin')
    const userToken = await login('budi')

    for (const pathname of ['/metrics', '/health/stats', '/health/circuits']) {
      assert.equal((await api(pathname)).status, 401, `${pathname} tanpa token`)
      assert.equal((await api(pathname, { token: userToken })).status, 403, `${pathname} customer`)
      assert.equal((await api(pathname, { token: adminToken })).status, 200, `${pathname} admin`)
    }

    const statsResponse = await api('/health/stats', { token: adminToken })
    const summary = statsResponse.json.data
    assert.equal(statsResponse.json.message, 'Berhasil')
    assert.equal(summary.inflight, 0)
    assert.equal(summary.requests.total, 4)
    assert.equal(summary.requests.serverErrors, 0)
    assert.equal(typeof summary.uptimeSeconds, 'number')
    assert.equal(typeof summary.latency.p50Ms, 'number')
    assert.equal(typeof summary.latency.p95Ms, 'number')
    assert.equal(summary.latency.buckets.at(-1).le, '+Inf')
    assert.equal(summary.latency.buckets.at(-1).count, summary.requests.total)
    for (let i = 1; i < summary.latency.buckets.length; i++) {
      assert.ok(summary.latency.buckets[i].count >= summary.latency.buckets[i - 1].count)
    }
    const productsRoute = summary.routes.find((row) => row.route === '/products/:id')
    const catalogRoute = summary.routes.find((row) => row.route === '/catalog')
    assert.equal(productsRoute.requests, 1)
    assert.equal(productsRoute.serverErrors, 0)
    assert.equal(typeof productsRoute.p95Ms, 'number')
    assert.equal(catalogRoute.requests, 1)
    const productUpstream = summary.upstreams.find((row) => row.name === 'product-service')
    const reviewUpstream = summary.upstreams.find((row) => row.name === 'review-service')
    assert.deepEqual(
      { ok: productUpstream.ok, error: productUpstream.error, rejected: productUpstream.rejected, retries: productUpstream.retries },
      { ok: 2, error: 0, rejected: 0, retries: 0 },
    )
    assert.deepEqual(
      { ok: reviewUpstream.ok, error: reviewUpstream.error, rejected: reviewUpstream.rejected, retries: reviewUpstream.retries },
      { ok: 3, error: 0, rejected: 0, retries: 0 },
    )

    const circuits = (await api('/health/circuits', { token: adminToken })).json.data
    assert.equal(circuits.length, 4)
    for (const circuit of circuits) {
      assert.equal(circuit.state, 'closed')
      assert.equal(circuit.failures, 0)
      assert.equal(circuit.retryAfterMs, 0)
    }
  })

  it('metrics ditampilkan dalam format Prometheus dengan bucket kumulatif yang valid', async () => {
    assert.equal((await api('/products/1')).status, 200)
    assert.equal((await api('/products/2')).status, 200)
    assert.equal((await api('/catalog')).status, 200)
    assert.equal((await api('/tidak-ada')).status, 404)
    const response = await api('/metrics', { as: 'admin' })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /text\/plain/)
    assert.ok(response.headers.get('content-type').includes('version=0.0.4'))
    assert.ok(response.text.includes('# HELP gateway_http_requests_total Jumlah request yang selesai dijawab gateway.'))
    assert.ok(response.text.includes('# TYPE gateway_http_requests_total counter'))
    assert.ok(response.text.includes('# TYPE gateway_http_request_duration_seconds histogram'))
    assert.ok(response.text.includes('# TYPE gateway_breaker_state gauge'))
    assert.ok(response.text.includes('# TYPE gateway_upstream_requests_total counter'))

    const parsed = parseMetrics(response.text)
    const find = (name, labels) => findSample(parsed, name, labels)
    assert.equal(find('gateway_http_requests_total', { method: 'GET', route: '/products/:id', status: '200' }).value, 2)
    assert.equal(find('gateway_http_requests_total', { method: 'GET', route: '/catalog', status: '200' }).value, 1)
    assert.equal(find('gateway_http_requests_total', { method: 'GET', route: 'other', status: '404' }).value, 1)
    assert.equal(find('gateway_http_requests_total', { method: 'POST', route: '/auth/login', status: '200' }).value, 1)

    for (const route of ['/products/:id', '/catalog', 'other', '/auth/login']) {
      const buckets = parsed.samples
        .filter((sample) => sample.name === 'gateway_http_request_duration_seconds_bucket' && sample.labels.route === route)
        .sort((a, b) => (a.labels.le === '+Inf' ? Infinity : Number(a.labels.le)) - (b.labels.le === '+Inf' ? Infinity : Number(b.labels.le)))
      const count = find('gateway_http_request_duration_seconds_count', { route })
      const sum = find('gateway_http_request_duration_seconds_sum', { route })
      assert.ok(buckets.length > 0, route)
      assert.equal(buckets.at(-1).labels.le, '+Inf')
      assert.equal(buckets.at(-1).value, count.value)
      assert.ok(sum.value >= 0)
      for (let i = 1; i < buckets.length; i++) assert.ok(buckets[i].value >= buckets[i - 1].value)
    }
    for (const upstream of ['product-service', 'cart-service', 'review-service', 'order-service']) {
      assert.equal(find('gateway_breaker_state', { upstream }).value, 0)
    }
    assert.ok(parsed.samples.some((sample) => sample.name === 'gateway_uptime_seconds'))
  })

  it('path karangan tidak menambah deret baru di metrics', async () => {
    for (let i = 0; i < 25; i++) await api(`/acak-${i}-${Math.random()}`)
    await sleep(60)
    const parsed = parseMetrics((await api('/metrics', { as: 'admin' })).text)
    const routes = new Set(parsed.samples.filter((sample) => sample.labels.route).map((sample) => sample.labels.route))
    assert.ok(routes.has('other'))
    assert.ok([...routes].every((route) => !route.includes('acak')))
    const other = parsed.samples.find(
      (sample) =>
        sample.name === 'gateway_http_requests_total' &&
        sample.labels.route === 'other' &&
        sample.labels.status === '404',
    )
    assert.ok(other.value >= 25)
  })

  it('access log mencatat path tanpa query, level status, dan endpoint internal di level debug', async () => {
    const ok = await api('/products/1?token=rahasia-query-123', { id: 'akses-log-0001' })
    assert.equal(ok.status, 200)
    assert.equal((await api('/tidak-ada', { id: 'akses-log-0002' })).status, 404)
    assert.equal((await api('/products/999', { id: 'akses-log-0003' })).status, 404)
    services.product.setFail('/products/1')
    assert.equal((await api('/products/1', { id: 'akses-log-0004' })).status, 503)
    const ids = ['akses-log-0001', 'akses-log-0002', 'akses-log-0003', 'akses-log-0004']
    await waitFor(() => ids.every((id) => logsOf(id).some((entry) => entry.msg === 'request selesai')))
    const accessOf = (id) => logsOf(id).find((item) => item.msg === 'request selesai')

    assert.equal(accessOf('akses-log-0001').path, '/products/1')
    assert.equal(accessOf('akses-log-0001').status, 200)
    assert.equal(accessOf('akses-log-0001').level, 'info')
    assert.ok(!rawOutput.includes('rahasia-query-123'))
    assert.equal(accessOf('akses-log-0002').status, 404)
    assert.equal(accessOf('akses-log-0002').level, 'info')
    assert.equal(accessOf('akses-log-0003').status, 404)
    assert.equal(accessOf('akses-log-0003').level, 'info')
    assert.equal(accessOf('akses-log-0004').status, 503)
    assert.equal(accessOf('akses-log-0004').level, 'error')

    const adminToken = await login('admin')
    const before = (await api('/health/stats', { token: adminToken })).json.data.requests.total
    assert.equal((await api('/metrics', { token: adminToken, id: 'akses-internal-0001' })).status, 200)
    const statsResponse = await api('/health/stats', { token: adminToken, id: 'akses-internal-0002' })
    assert.equal(statsResponse.status, 200)
    assert.equal(statsResponse.json.data.requests.total, before)
    await waitFor(
      () =>
        logsOf('akses-internal-0001').some((item) => item.msg === 'request selesai') &&
        logsOf('akses-internal-0002').some((item) => item.msg === 'request selesai'),
    )
    assert.equal(accessOf('akses-internal-0001').level, 'debug')
    assert.equal(accessOf('akses-internal-0001').path, '/metrics')
    assert.equal(accessOf('akses-internal-0002').level, 'debug')
    assert.equal(accessOf('akses-internal-0002').path, '/health/stats')
  })

  it('kegagalan sementara diulang lalu katalog tetap utuh', async () => {
    services.product.setFailFirst('/products', 2, 503)
    const res = await api('/catalog', { id: 'katalog-retry-0001' })
    assert.equal(res.status, 200)
    assert.equal(res.json.meta.stale, false)
    assert.deepEqual(res.json.meta.degraded, [])
    assert.equal(res.json.data.length, 3)
    assert.ok(res.json.data.every((product) => product.rating?.total_reviews !== undefined))
    assert.ok(res.json.data.every((product) => product.name && product.price))

    await waitFor(() => logsOf('katalog-retry-0001').some((entry) => entry.msg === 'request selesai'))
    const entries = logsOf('katalog-retry-0001')
    const retries = entries.filter((entry) => entry.msg === 'mengulang panggilan ke service')
    assert.equal(retries.length, 2)
    assert.deepEqual(retries.map((entry) => entry.attempt), [1, 2])
    for (const event of retries) {
      assert.equal(event.level, 'warn')
      assert.equal(event.upstream, 'product-service')
      assert.equal(event.path, '/products')
      assert.equal(event.status, 503)
      assert.equal(event.code, 'HTTP')
      assert.equal(typeof event.delayMs, 'number')
      assert.ok(event.delayMs >= 0)
    }
    assert.equal(entries.filter((entry) => entry.msg === 'circuit breaker berpindah keadaan').length, 0)

    const access = entries.find((entry) => entry.msg === 'request selesai')
    assert.equal(access.path, '/catalog')
    assert.equal(access.status, 200)
    assert.equal(access.level, 'info')

    const circuits = (await api('/health/circuits', { as: 'admin' })).json.data
    assert.equal(circuits.find((circuit) => circuit.name === 'product-service').state, 'closed')
  })

  it('service lambat membuat breaker terbuka dan katalog dikirim tanpa rating', async () => {
    for (const id of [1, 2, 3]) services.review.setSlow(`/reviews/product/${id}`, 4000)
    const res = await api('/catalog', { id: 'katalog-lambat-001' })
    assert.equal(res.status, 200)
    assert.equal(res.json.meta.stale, false)
    assert.deepEqual(res.json.meta.degraded, ['review-service'])
    assert.equal(res.json.data.length, 3)
    assert.ok(res.json.data.every((product) => product.rating === null))

    await waitFor(() => logsOf('katalog-lambat-001').some((entry) => entry.msg === 'request selesai'))
    const entries = logsOf('katalog-lambat-001')
    const retries = entries.filter((entry) => entry.msg === 'mengulang panggilan ke service')
    assert.ok(retries.length >= 1)
    assert.ok(
      retries.some(
        (event) =>
          event.level === 'warn' &&
          event.upstream === 'review-service' &&
          event.path.startsWith('/reviews/product/') &&
          event.attempt === 1 &&
          event.status === 0 &&
          event.code === 'TIMEOUT',
      ),
    )
    const transition = entries.find(
      (entry) => entry.msg === 'circuit breaker berpindah keadaan' && entry.upstream === 'review-service',
    )
    assert.deepEqual(
      { level: transition?.level, from: transition?.from, to: transition?.to },
      { level: 'warn', from: 'closed', to: 'open' },
    )
    const degraded = entries.find((entry) => entry.msg === 'katalog dikirim tanpa rating')
    assert.deepEqual(degraded.degraded, ['review-service'])
    assert.equal(degraded.products, 3)
    assert.equal(degraded.level, 'warn')

    const access = entries.find((entry) => entry.msg === 'request selesai')
    assert.equal(access.path, '/catalog')
    assert.equal(access.status, 200)
    assert.equal(access.level, 'info')

    const circuits = (await api('/health/circuits', { as: 'admin' })).json.data
    const reviewCircuit = circuits.find((circuit) => circuit.name === 'review-service')
    assert.equal(reviewCircuit.state, 'open')
    assert.equal(reviewCircuit.failures, 3)
    assert.ok(reviewCircuit.retryAfterMs > 0)
  })

  it('request yang ditolak circuit breaker dijawab 503 dan dicatat', async () => {
    services.review.setFail('/reviews/product/7', 503)
    for (let i = 0; i < 3; i++) {
      const failed = await api('/reviews/product/7', { id: `reject-sebelum-000${i}` })
      assert.equal(failed.status, 503)
    }
    const seenBefore = services.review.seen.length
    const rejected = await api('/reviews/product/7', { id: 'reject-breaker-0001' })
    assert.equal(rejected.status, 503)
    assert.equal(rejected.headers.get('retry-after'), '1')
    assert.equal(rejected.json.message, 'review-service sedang tidak tersedia, coba lagi sebentar lagi')
    assert.equal(services.review.seen.length, seenBefore)

    await waitFor(() => logsOf('reject-breaker-0001').some((entry) => entry.msg === 'request selesai'))
    const entries = logsOf('reject-breaker-0001')
    const warn = entries.find((entry) => entry.msg === 'request ditolak circuit breaker')
    assert.equal(warn.level, 'warn')
    assert.equal(warn.upstream, 'review-service')
    assert.ok(warn.retryAfterMs > 0)
    const access = entries.find((entry) => entry.msg === 'request selesai')
    assert.equal(access.path, '/reviews/product/7')
    assert.equal(access.status, 503)
    assert.equal(access.level, 'error')

    const parsed = parseMetrics((await api('/metrics', { as: 'admin' })).text)
    assert.ok(
      findSample(parsed, 'gateway_upstream_requests_total', { upstream: 'review-service', outcome: 'rejected' }).value >= 1,
    )
    assert.ok(
      findSample(parsed, 'gateway_upstream_requests_total', { upstream: 'review-service', outcome: 'error' }).value >= 3,
    )
    const circuit = (await api('/health/circuits', { as: 'admin' })).json.data.find(
      (item) => item.name === 'review-service',
    )
    assert.equal(circuit.state, 'open')
    assert.equal(circuit.failures, 3)
  })

  it('proxy mencatat kegagalan service dan membedakan timeout dari gangguan jaringan', async () => {
    services.product.setSlow('/products/1', 500)
    const timedOut = await api('/products/1', { id: 'proxy-timeout-0001' })
    assert.equal(timedOut.status, 504)
    assert.equal(timedOut.json.message, 'product-service terlalu lama menjawab')

    services.product.setDrop('/products/2')
    const dropped = await api('/products/2', { id: 'proxy-network-0001' })
    assert.equal(dropped.status, 502)
    assert.equal(dropped.json.message, 'product-service sedang bermasalah')

    const ids = ['proxy-timeout-0001', 'proxy-network-0001']
    await waitFor(() => ids.every((id) => logsOf(id).some((entry) => entry.msg === 'request selesai')))
    const timeoutLog = logsOf('proxy-timeout-0001').find((entry) => entry.msg === 'proxy gagal menghubungi service')
    assert.equal(timeoutLog.level, 'warn')
    assert.equal(timeoutLog.upstream, 'product-service')
    assert.equal(timeoutLog.code, 'TIMEOUT')
    assert.ok(timeoutLog.ms >= 200, `ms ${timeoutLog.ms}`)
    const timeoutAccess = logsOf('proxy-timeout-0001').find((entry) => entry.msg === 'request selesai')
    assert.equal(timeoutAccess.path, '/products/1')
    assert.equal(timeoutAccess.status, 504)
    assert.equal(timeoutAccess.level, 'error')

    const networkLog = logsOf('proxy-network-0001').find((entry) => entry.msg === 'proxy gagal menghubungi service')
    assert.equal(networkLog.level, 'warn')
    assert.equal(networkLog.upstream, 'product-service')
    assert.equal(networkLog.code, 'NETWORK')
    assert.ok(networkLog.ms < 200, `ms ${networkLog.ms}`)
    const networkAccess = logsOf('proxy-network-0001').find((entry) => entry.msg === 'request selesai')
    assert.equal(networkAccess.path, '/products/2')
    assert.equal(networkAccess.status, 502)
    assert.equal(networkAccess.level, 'error')

    const summary = (await api('/health/stats', { as: 'admin' })).json.data
    const product = summary.upstreams.find((row) => row.name === 'product-service')
    assert.deepEqual(
      { ok: product.ok, error: product.error, rejected: product.rejected },
      { ok: 0, error: 2, rejected: 0 },
    )
    const circuit = (await api('/health/circuits', { as: 'admin' })).json.data.find(
      (item) => item.name === 'product-service',
    )
    assert.equal(circuit.state, 'closed')
    assert.equal(circuit.failures, 2)
  })

  it('product-service gagal memakai daftar cadangan dan menandai X-Cache stale', async () => {
    const first = await api('/catalog', { id: 'fallback-awal-0001' })
    assert.equal(first.status, 200)
    assert.equal(first.json.meta.stale, false)
    assert.equal(first.headers.get('x-cache'), null)

    services.product.setFail('/products', 503)
    const second = await api('/catalog', { id: 'fallback-stale-0001' })
    assert.equal(second.status, 200)
    assert.equal(second.headers.get('x-cache'), 'stale')
    assert.equal(second.json.meta.stale, true)
    assert.deepEqual(second.json.meta.degraded, [])
    assert.deepEqual(second.json.data, first.json.data)

    await waitFor(() => logsOf('fallback-stale-0001').some((entry) => entry.msg === 'request selesai'))
    const entries = logsOf('fallback-stale-0001')
    const retries = entries.filter((entry) => entry.msg === 'mengulang panggilan ke service')
    assert.equal(retries.length, 2)
    assert.deepEqual(retries.map((entry) => entry.attempt), [1, 2])
    assert.ok(retries.every((entry) => entry.upstream === 'product-service' && entry.path === '/products'))

    const fallback = entries.find((entry) => entry.msg === 'product-service gagal, memakai daftar produk cadangan')
    assert.equal(fallback.level, 'warn')
    assert.equal(fallback.error.name, 'UpstreamError')
    assert.equal(fallback.error.code, 'HTTP')
    assert.match(fallback.error.message, /503/)
    assert.equal(typeof fallback.ageMs, 'number')
    assert.ok(fallback.ageMs >= 0)

    const transition = entries.find((entry) => entry.msg === 'circuit breaker berpindah keadaan')
    assert.deepEqual({ from: transition?.from, to: transition?.to }, { from: 'closed', to: 'open' })
    const access = entries.find((entry) => entry.msg === 'request selesai')
    assert.equal(access.path, '/catalog')
    assert.equal(access.status, 200)
    assert.equal(access.level, 'info')

    const circuit = (await api('/health/circuits', { as: 'admin' })).json.data.find(
      (item) => item.name === 'product-service',
    )
    assert.equal(circuit.state, 'open')
    assert.equal(circuit.failures, 3)
  })

  it('circuit breaker mencoba lagi setelah reset dan kembali closed kalau service sehat', async () => {
    services.product.setFail('/products', 503)
    const failed = await api('/catalog', { id: 'pulih-gagal-0001' })
    assert.equal(failed.status, 502)
    assert.equal(failed.json.message, 'product-service sedang bermasalah')
    await waitFor(() => logsOf('pulih-gagal-0001').some((entry) => entry.msg === 'request selesai'))
    const noFallback = logsOf('pulih-gagal-0001').find(
      (entry) => entry.msg === 'product-service gagal dan tidak ada data cadangan',
    )
    assert.equal(noFallback.level, 'error')
    assert.equal(noFallback.error.name, 'UpstreamError')
    const opened = (await api('/health/circuits', { as: 'admin' })).json.data.find(
      (item) => item.name === 'product-service',
    )
    assert.equal(opened.state, 'open')
    assert.equal(opened.failures, 3)

    services.product.clearBehavior()
    await sleep(650)
    const recovered = await api('/catalog', { id: 'pulih-sehat-0001' })
    assert.equal(recovered.status, 200)
    assert.equal(recovered.json.meta.stale, false)
    assert.deepEqual(recovered.json.meta.degraded, [])
    assert.ok(recovered.json.data.every((product) => product.rating?.total_reviews !== undefined))
    await waitFor(() => logsOf('pulih-sehat-0001').some((entry) => entry.msg === 'request selesai'))

    const transitions = gatewayLogs
      .filter(
        (entry) =>
          entry.msg === 'circuit breaker berpindah keadaan' && entry.upstream === 'product-service',
      )
      .map((entry) => ({ level: entry.level, from: entry.from, to: entry.to }))
    assert.deepEqual(transitions, [
      { level: 'warn', from: 'closed', to: 'open' },
      { level: 'info', from: 'open', to: 'half-open' },
      { level: 'info', from: 'half-open', to: 'closed' },
    ])
    const circuit = (await api('/health/circuits', { as: 'admin' })).json.data.find(
      (item) => item.name === 'product-service',
    )
    assert.equal(circuit.state, 'closed')
    assert.equal(circuit.failures, 0)
    assert.equal(circuit.retryAfterMs, 0)
  })

  it('tools/monitor.js --once keluar 0 saat sehat dan 1 saat ada peringatan', async () => {
    const env = {
      ...environment(),
      GATEWAY_URL: `http://127.0.0.1:${gatewayPort}`,
      MONITOR_USER: 'admin',
      MONITOR_PASSWORD: 'rahasia123',
    }
    const healthy = await runNode(['tools/monitor.js', '--once', '--interval', '100'], env)
    assert.equal(healthy.code, 0, healthy.stdout + healthy.stderr)
    assert.match(healthy.stdout, /gateway: up/)
    assert.ok(healthy.stdout.includes('5xx 0.0%'))
    assert.ok(healthy.stdout.includes('Tidak ada peringatan.'))
    assert.ok(healthy.stdout.includes('product-service'))
    assert.ok(healthy.stdout.includes('closed'))
    assert.ok(!healthy.stdout.includes('PERINGATAN'))

    services.review.setHealthDown()
    const trouble = await runNode(['tools/monitor.js', '--once', '--interval', '100'], env)
    assert.equal(trouble.code, 1, trouble.stdout + trouble.stderr)
    assert.match(trouble.stdout, /gateway: up/)
    assert.ok(trouble.stdout.includes('PERINGATAN'))
    assert.ok(trouble.stdout.includes('- review-service tidak menjawab /health'))
    assert.ok(trouble.stdout.includes('review-service'))
    assert.ok(trouble.stdout.includes('tidak menjawab'))
    assert.ok(!trouble.stdout.includes('Tidak ada peringatan.'))
  })
})
