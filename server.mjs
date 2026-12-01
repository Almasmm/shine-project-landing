import { createReadStream } from 'node:fs'
import { appendFile, mkdir, readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { performance } from 'node:perf_hooks'
import { pipeline } from 'node:stream/promises'
import { SpanStatusCode, trace } from '@opentelemetry/api'

const port = Number(process.env.PORT || 5173)
const dist = resolve(process.env.DIST_DIR || 'dist')
const dataFile = resolve(process.env.SUBMISSIONS_FILE || join('data', 'submissions.jsonl'))
const emailLog = dataFile + '.sent'
const recipients = (process.env.BOOKING_RECIPIENTS || '').split(',').map((value) => value.trim()).filter(Boolean)
const canSendEmail = Boolean(process.env.RESEND_API_KEY && process.env.BOOKING_FROM && recipients.length)
const rumEnabled = process.env.RUM_ENABLED === '1'

if (process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  const [{ TracerProvider, BatchSpanProcessor }, { OTLPTraceExporter }, { resourceFromAttributes }] = await Promise.all([
    import('@opentelemetry/sdk-trace'),
    import('@opentelemetry/exporter-trace-otlp-http'),
    import('@opentelemetry/resources'),
  ])
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ 'service.name': process.env.OTEL_SERVICE_NAME || 'shine-landing' }),
    spanProcessors: [new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ timeoutMillis: 5000 }) })],
  })
  trace.setGlobalTracerProvider(provider)
  process.once('SIGTERM', () => provider.shutdown().finally(() => process.exit(0)))
}

const tracer = trace.getTracer('shine-landing')
const mime = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.avif': 'image/avif',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
}

const redirects = new Map([
  ['/restaurants', '/#restaurants'],
  ['/about', '/#restaurants'],
  ['/events', '/booking'],
  ['/contacts', '/#location'],
])

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': mime['.json'], 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

async function readBody(request, limit) {
  if (Number(request.headers['content-length']) > limit) throw new HttpError(413, 'Payload too large')
  let size = 0
  const chunks = []
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'Payload too large')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks, size).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Invalid JSON')
  }
}

function validateSubmission(submission) {
  const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
  if (!submission || typeof submission.id !== 'string' || !uuid.test(submission.id)
      || !['booking', 'subscription'].includes(submission.type)
      || !submission.payload || typeof submission.payload !== 'object' || Array.isArray(submission.payload)) {
    throw new HttpError(400, 'Invalid submission')
  }
  return { id: submission.id.toLowerCase(), type: submission.type, submitted_at: new Date().toISOString(), payload: submission.payload }
}

const jobs = new Map()
const saved = new Set()
const writes = new Map()
let appendTail = Promise.resolve()

async function readOptional(file) {
  try { return await readFile(file, 'utf8') } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw error
  }
}

const [history, delivered] = await Promise.all([readOptional(dataFile), readOptional(emailLog)])
const deliveredIds = new Set(delivered.split('\n').map((id) => id.trim()))
for (const line of history.split('\n').filter(Boolean)) {
  let submission
  try { submission = JSON.parse(line) } catch {
    console.error('Skipped a malformed record in submissions.jsonl')
    continue
  }
  if (!submission?.id) continue
  saved.add(String(submission.id).toLowerCase())
  const { notification_pending, ...details } = submission
  if (notification_pending && !deliveredIds.has(submission.id)) {
    jobs.set(submission.id, { submission: details, nextAttempt: 0, attempts: 0 })
  }
}

async function sendEmail(submission) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `shine-booking/${submission.id}`,
    },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      from: process.env.BOOKING_FROM,
      to: recipients,
      subject: submission.type === 'booking' ? 'Новая заявка Shine Project' : 'Новая подписка Shine Project',
      text: JSON.stringify(submission, null, 2),
    }),
  })
  await response.body?.cancel()
  if (!response.ok) throw new Error(`Resend returned ${response.status}`)
}

let processing = false
async function processEmails() {
  if (!canSendEmail || processing || !jobs.size) return
  processing = true
  try {
    const due = [...jobs.values()].filter((job) => job.nextAttempt <= Date.now()).slice(0, 5)
    for (const job of due) {
      const span = tracer.startSpan('booking.email.deliver')
      try {
        await sendEmail(job.submission)
        await appendFile(emailLog, job.submission.id + '\n', { flush: true })
        jobs.delete(job.submission.id)
      } catch (error) {
        job.attempts += 1
        job.nextAttempt = Date.now() + Math.min(60_000 * 2 ** (job.attempts - 1), 3_600_000)
        span.setStatus({ code: SpanStatusCode.ERROR })
        console.error('Booking email delivery failed', error.message)
      } finally {
        span.end()
      }
    }
  } finally {
    processing = false
  }
}

if (canSendEmail) {
  setInterval(processEmails, 5000).unref()
  setImmediate(processEmails)
}

async function saveSubmission(submission) {
  if (saved.has(submission.id)) return
  if (writes.has(submission.id)) return writes.get(submission.id)
  const write = appendTail.then(async () => {
    await mkdir(dirname(dataFile), { recursive: true })
    await appendFile(dataFile, `${JSON.stringify({ ...submission, notification_pending: canSendEmail })}\n`, { flush: true })
    saved.add(submission.id)
    if (canSendEmail) {
      jobs.set(submission.id, { submission, nextAttempt: 0, attempts: 0 })
      setImmediate(processEmails)
    }
  })
  appendTail = write.catch(() => {})
  writes.set(submission.id, write)
  try { await write } finally { writes.delete(submission.id) }
}

const limits = new Map()
setInterval(() => {
  const now = Date.now()
  for (const [key, value] of limits) if (value.reset <= now) limits.delete(key)
}, 60_000).unref()

function rateLimit(request, response, route, max) {
  const key = `${route}:${request.socket.remoteAddress}`
  const now = Date.now()
  const current = limits.get(key)
  const bucket = current?.reset > now ? current : { reset: now + 60_000, count: 0 }
  limits.set(key, bucket)
  bucket.count += 1
  if (bucket.count > max) {
    response.setHeader('Retry-After', Math.ceil((bucket.reset - now) / 1000))
    throw new HttpError(429, 'Too many requests')
  }
}

async function fileInfo(file) {
  try {
    const info = await stat(file)
    return info.isFile() ? info : null
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null
    throw error
  }
}

function acceptedEncodings(header = '') {
  const accepted = new Map(header.toLowerCase().split(',').map((part) => {
    const [coding, ...parameters] = part.trim().split(';')
    const quality = parameters.find((parameter) => parameter.trim().startsWith('q='))
    return [coding, quality ? Number(quality.trim().slice(2)) : 1]
  }))
  return ['br', 'gzip']
    .map((coding) => [coding, accepted.get(coding) ?? accepted.get('*') ?? 0])
    .filter(([, quality]) => quality > 0 && quality <= 1)
    .sort((a, b) => b[1] - a[1])
    .map(([coding]) => coding)
}

async function serveStatic(request, response, path, started) {
  const requested = resolve(dist, '.' + path)
  const inside = relative(dist, requested)
  if (inside === '..' || inside.startsWith('..' + sep) || resolve(dist, inside) !== requested) {
    throw new HttpError(404, 'Not found')
  }
  const extension = extname(path)
  if (['.br', '.gz'].includes(extension) || inside.startsWith('.')) throw new HttpError(404, 'Not found')
  let file = extension ? requested : join(requested, 'index.html')
  let info = await fileInfo(file)
  let status = 200
  if (!info && !extension) {
    file = join(dist, 'spa.html')
    info = await fileInfo(file)
    status = 404
  }
  if (!info) throw new HttpError(404, 'Not found')
  const contentType = mime[extname(file)] || 'application/octet-stream'

  for (const coding of acceptedEncodings(request.headers['accept-encoding'])) {
    const compressed = file + (coding === 'br' ? '.br' : '.gz')
    const compressedInfo = await fileInfo(compressed)
    if (!compressedInfo) continue
    file = compressed
    info = compressedInfo
    response.setHeader('Content-Encoding', coding)
    break
  }

  const etag = `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}-${extname(file)}"`
  response.setHeader('Vary', 'Accept-Encoding')
  response.setHeader('ETag', etag)
  response.setHeader('Cache-Control', inside.startsWith('assets' + sep) ? 'public, max-age=31536000, immutable' : 'no-cache')
  response.setHeader('Content-Type', contentType)
  response.setHeader('Server-Timing', `app;dur=${(performance.now() - started).toFixed(1)}`)
  if (status === 200 && request.headers['if-none-match']?.split(',').map((value) => value.trim()).some((value) => value === etag || value === '*')) {
    response.writeHead(304)
    return response.end()
  }
  response.writeHead(status, { 'Content-Length': info.size })
  if (request.method === 'HEAD') return response.end()
  await pipeline(createReadStream(file), response)
}

async function receiveMetric(request, response) {
  if (!rumEnabled) throw new HttpError(404, 'Not found')
  rateLimit(request, response, 'rum', 120)
  const metric = await readBody(request, 1024)
  if (!['LCP', 'INP', 'CLS', 'TTFB'].includes(metric?.name) || !Number.isFinite(metric.value) || metric.value < 0
      || !['good', 'needs-improvement', 'poor'].includes(metric.rating)
      || !['/', '/booking', '/restaurants/absent', '/restaurants/diamond', '/restaurants/qurmet', '/other'].includes(metric.route)) {
    throw new HttpError(400, 'Invalid metric')
  }
  console.log(JSON.stringify({ event: 'web-vital', name: metric.name, value: metric.value, rating: metric.rating, route: metric.route }))
  response.writeHead(204, { 'Cache-Control': 'no-store' }).end()
}

const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000, connectionsCheckingInterval: 1000 }, async (request, response) => {
  const started = performance.now()
  response.setHeader('X-Content-Type-Options', 'nosniff')
  let span

  try {
    const url = new URL(request.url, 'http://localhost')
    const path = decodeURIComponent(url.pathname).replace(/\/$/, '') || '/'
    if (request.method === 'POST' && path === '/rum') return await receiveMetric(request, response)
    if (request.method === 'POST' && path === '/submissions') {
      span = tracer.startSpan('POST /submissions', { attributes: { 'http.request.method': 'POST', 'http.route': '/submissions' } })
      rateLimit(request, response, 'submissions', 12)
      const submission = validateSubmission(await readBody(request, 64 * 1024))
      await saveSubmission(submission)
      response.setHeader('Server-Timing', `app;dur=${(performance.now() - started).toFixed(1)}`)
      return json(response, 202, { data: { public_id: submission.id }, saved: true })
    }

    if (request.method === 'GET' || request.method === 'HEAD') {
      if (path === '/health') return json(response, 200, { status: 'ok' })
      if (redirects.has(path)) {
        const [target, hash] = redirects.get(path).split('#')
        return response.writeHead(302, { Location: target + url.search + (hash ? '#' + hash : ''), 'Cache-Control': 'no-cache' }).end()
      }
      return await serveStatic(request, response, path, started)
    }

    throw new HttpError(405, 'Method not allowed')
  } catch (error) {
    if (response.destroyed || response.headersSent) return
    const status = error.status || (error instanceof URIError ? 400 : 500)
    if (status === 500) {
      span?.setStatus({ code: SpanStatusCode.ERROR })
      console.error('Request failed', error.code || error.name)
    }
    if (status === 413) {
      response.setHeader('Connection', 'close')
      request.resume()
    }
    json(response, status, status === 500 ? { message: 'Internal server error' } : { message: error.message })
  } finally {
    span?.setAttribute('http.response.status_code', response.statusCode)
    span?.end()
  }
})

server.listen(port, '0.0.0.0', () => console.log(`Landing listening on http://0.0.0.0:${port}`))
