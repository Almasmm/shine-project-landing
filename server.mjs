import { appendFile, mkdir, readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { createServer } from 'node:http'

const port = Number(process.env.PORT || 5173)
const dist = process.env.DIST_DIR || join(process.cwd(), 'dist')
const dataFile = process.env.SUBMISSIONS_FILE || join(process.cwd(), 'data', 'submissions.jsonl')
const recipients = (process.env.BOOKING_RECIPIENTS || '').split(',').map((value) => value.trim()).filter(Boolean)

const mime = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(body))
}

async function readBody(request) {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > 64 * 1024) throw new Error('Payload too large')
  }
  return JSON.parse(body)
}

async function sendEmail(submission) {
  if (!process.env.RESEND_API_KEY || !process.env.BOOKING_FROM || recipients.length === 0) return false
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.BOOKING_FROM,
      to: recipients,
      subject: submission.type === 'booking' ? 'Новая заявка Shine Project' : 'Новая подписка Shine Project',
      text: JSON.stringify(submission, null, 2),
    }),
  })
  if (!response.ok) throw new Error(`Resend returned ${response.status}`)
  return true
}

async function serveStatic(request, response) {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
  const requested = normalize(pathname).replace(/^([/\\])+/, '')
  let file = join(dist, requested || 'index.html')
  if (!file.startsWith(dist)) return json(response, 403, { message: 'Forbidden' })
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html')
  } catch {
    file = join(dist, 'index.html')
  }
  try {
    const content = await readFile(file)
    response.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' })
    response.end(content)
  } catch {
    json(response, 404, { message: 'Not found' })
  }
}

createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/health') return json(response, 200, { status: 'ok' })
  if (request.method === 'POST' && request.url === '/submissions') {
    try {
      const submission = await readBody(request)
      await mkdir(join(dataFile, '..'), { recursive: true })
      await appendFile(dataFile, `${JSON.stringify(submission)}\n`, 'utf8')
      let emailSent = false
      try { emailSent = await sendEmail(submission) } catch (error) { console.error(error.message) }
      return json(response, 202, { data: { public_id: submission.id }, saved: true, email_sent: emailSent })
    } catch (error) {
      return json(response, 400, { message: error.message })
    }
  }
  if (request.method === 'GET' || request.method === 'HEAD') return serveStatic(request, response)
  json(response, 405, { message: 'Method not allowed' })
}).listen(port, '0.0.0.0', () => console.log(`Landing listening on http://0.0.0.0:${port}`))
