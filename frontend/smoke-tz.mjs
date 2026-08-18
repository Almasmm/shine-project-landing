import { chromium } from 'playwright'

const BASE = 'http://127.0.0.1:5173'
const OUT = process.argv[2] || '.'

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } })
const page = await ctx.newPage()

const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`[console] ${m.text()}`)
})
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`))
page.on('response', (r) => {
  if (r.status() >= 400 && r.url().includes('/api/')) errors.push(`[http ${r.status()}] ${r.url()}`)
})

const shot = async (name) => {
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true })
  console.log('shot:', name)
}

// 1. Публичный лендинг
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await shot('01-landing')
console.log('title:', await page.title())
console.log('brand on page:', await page.locator('text=Shine project').first().isVisible())
console.log('tagline:', await page.locator('text=By Nurakhmetova').first().isVisible())

// 2. Вход
await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
await page.fill('input[type=email]', 'owner@shineproject.kz')
await page.fill('input[type=password]', 'password')
await page.click("button[type=submit]")
await page.waitForURL('**/dashboard**', { timeout: 20000 })
await shot('02-dashboard')

const go = async (path, name) => {
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' })
  await shot(name)
}

await go('/dashboard/payment-control', '03-payment-control')

// Вкладки панели оплат
await page.click('button[role=tab]:has-text("Наличные на руках")')
await shot('04-cash-on-hand')
await page.click('button[role=tab]:has-text("Убытки по вине админа")')
await shot('05-admin-faults')

await go('/dashboard/tasks', '06-tasks')
await go('/dashboard/owner', '07-owner-panel')
await go('/dashboard/suppliers', '08-suppliers')
await page.click('button[role=tab]:has-text("Прайс поставщика")')
await shot('09-product-prices')
await go('/dashboard/restaurants/1', '10-restaurant-halls')
await go('/dashboard/menu', '11-menu-foodcost')
await go('/dashboard/events', '12-events')

console.log('\n--- errors ---')
console.log(errors.length ? errors.join('\n') : 'нет ошибок')

await browser.close()
