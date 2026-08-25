import { chromium } from 'playwright'

const target = process.argv[2] || 'all'
const landingUrl = process.env.LANDING_URL || 'http://localhost:5173'
const dashboardUrl = process.env.DASHBOARD_URL || 'http://localhost:5174'
const failures = []

function watch(page, label) {
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(`${label} console: ${message.text()}`)
  })
  page.on('pageerror', (error) => failures.push(`${label} pageerror: ${error.message}`))
  page.on('requestfailed', (request) => failures.push(`${label} request failed: ${request.method()} ${request.url()} (${request.failure()?.errorText})`))
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(`${label} HTTP ${response.status()}: ${response.url()}`)
  })
}

async function checkLanding(browser) {
  const page = await browser.newPage()
  watch(page, 'landing')
  await page.goto(landingUrl, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: /Shine project/i }).first().waitFor()
  await page.goto(`${landingUrl}/restaurants/absent`, { waitUntil: 'networkidle' })
  await page.getByRole('heading').first().waitFor()
  await page.goto(`${landingUrl}/#booking`, { waitUntil: 'networkidle' })
  await page.locator('#booking').waitFor()
  await page.locator('#booking button:has(img)').first().click()
  await page.getByRole('button', { name: /Далее/ }).click()
  const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  await page.locator('#booking input[type="date"]').fill(futureDate)
  const availability = page.waitForResponse((response) => response.url().includes('/availability') && response.status() === 200)
  await page.getByRole('button', { name: /Далее/ }).click()
  await availability
  await page.getByText('Время начала').waitFor()
  if (await page.locator('#booking button').filter({ hasText: /^\d{2}:\d{2}$/ }).count() === 0) {
    failures.push('landing calendar: no time slots rendered')
  }
  await page.close()
}

async function checkDashboard(browser) {
  const page = await browser.newPage()
  watch(page, 'dashboard')
  await page.goto(`${dashboardUrl}/login`, { waitUntil: 'networkidle' })
  await page.locator('input[type="email"]').fill(process.env.SMOKE_EMAIL || 'owner@shineproject.kz')
  await page.locator('input[type="password"]').fill(process.env.SMOKE_PASSWORD || 'password')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/dashboard(?:\/|$)/)
  await page.getByRole('navigation').waitFor()

  const links = await page.locator('nav a[href^="/dashboard"]').evaluateAll((nodes) =>
    [...new Set(nodes.map((node) => node.getAttribute('href')))]
  )
  if (links.length !== 18) failures.push(`dashboard sidebar: expected 18 links, got ${links.length}`)

  for (const href of links) {
    console.log(`Checking ${href}`)
    await page.goto(`${dashboardUrl}${href}`, { waitUntil: 'networkidle' })
    try {
      await page.locator('main').waitFor({ timeout: 15_000 })
    } catch (error) {
      throw new Error(`Dashboard route did not render its main region: ${href}`, { cause: error })
    }
  }
  await page.close()
}

const browser = await chromium.launch({ headless: true })
try {
  if (target === 'all' || target === 'landing') await checkLanding(browser)
  if (target === 'all' || target === 'dashboard') await checkDashboard(browser)
} finally {
  await browser.close()
}

if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log(`Smoke passed: ${target}`)
}
