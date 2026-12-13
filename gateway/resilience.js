import CircuitBreaker from 'opossum'

const REQUEST_TIMEOUT_MS = 1500
const MAX_RETRIES = 2
const RETRY_BASE_DELAY_MS = 200
const RETRY_JITTER_MS = 100
const CIRCUIT_TIMEOUT_MS = 6500
const CIRCUIT_RESET_TIMEOUT_MS = 10000
const CIRCUIT_ERROR_THRESHOLD = 50
const CIRCUIT_VOLUME_THRESHOLD = 2
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504])

class ServiceRequestError extends Error {
  constructor(message, { retryable, cause, timeout = false } = {}) {
    super(message, { cause })
    this.name = 'ServiceRequestError'
    this.retryable = retryable
    this.timeout = timeout
  }
}

async function fetchJson(url, options, serviceName) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })

      if (!response.ok) {
        throw new ServiceRequestError(
          `${serviceName} merespons HTTP ${response.status}`,
          { retryable: TRANSIENT_STATUSES.has(response.status) },
        )
      }

      try {
        return await response.json()
      } catch (error) {
        const timeout = error.name === 'TimeoutError' || error.name === 'AbortError'
        throw new ServiceRequestError(
          timeout
            ? `${serviceName} timeout saat membaca respons`
            : `${serviceName} mengembalikan JSON yang tidak valid`,
          { retryable: timeout, cause: error, timeout },
        )
      }
    } catch (error) {
      const timeout = error.name === 'TimeoutError'
        || error.name === 'AbortError'
        || (error instanceof ServiceRequestError && error.timeout)
      const requestError = error instanceof ServiceRequestError
        ? error
        : new ServiceRequestError(
          timeout
            ? `${serviceName} timeout setelah ${REQUEST_TIMEOUT_MS} ms`
            : `${serviceName} gagal dihubungi`,
          { retryable: true, cause: error },
        )

      if (timeout) {
        console.warn(`[resilience] Timeout ${serviceName}: ${url}`)
      }

      if (!requestError.retryable || attempt === MAX_RETRIES) {
        throw requestError
      }

      const retryNumber = attempt + 1
      const delay = RETRY_BASE_DELAY_MS * (2 ** attempt)
        + Math.floor(Math.random() * (RETRY_JITTER_MS + 1))
      console.warn(
        `[resilience] Retry ${retryNumber}/${MAX_RETRIES} ${serviceName} dalam ${delay} ms: ${requestError.message}`,
      )
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

function createCircuitBreaker(serviceName) {
  let state = 'CLOSED'
  const breaker = new CircuitBreaker(
    (url, options) => fetchJson(url, options, serviceName),
    {
      timeout: CIRCUIT_TIMEOUT_MS,
      errorThresholdPercentage: CIRCUIT_ERROR_THRESHOLD,
      volumeThreshold: CIRCUIT_VOLUME_THRESHOLD,
      resetTimeout: CIRCUIT_RESET_TIMEOUT_MS,
      errorFilter: (error) => error.retryable === false,
    },
  )

  breaker.on('open', () => {
    console.error(`[resilience] Circuit ${serviceName}: ${state} -> OPEN`)
    state = 'OPEN'
  })
  breaker.on('halfOpen', () => {
    console.warn(`[resilience] Circuit ${serviceName}: ${state} -> HALF-OPEN`)
    state = 'HALF-OPEN'
  })
  breaker.on('close', () => {
    console.info(`[resilience] Circuit ${serviceName}: ${state} -> CLOSED`)
    state = 'CLOSED'
  })
  breaker.on('timeout', () => {
    console.error(`[resilience] Circuit ${serviceName}: batas waktu circuit terlampaui`)
  })

  return breaker
}

export const productCircuit = createCircuitBreaker('Product Service')
export const reviewCircuit = createCircuitBreaker('Review Service')
