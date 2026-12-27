import { rehearse } from './repeat-browser.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const server = spawn(process.execPath, ['src/server.mjs'], {
  env: {
    ...process.env,
    PORT: '44179',
    DB_FILE: ':memory:',
    LIVE: '0',
    ADMIN_PASSWORD: '',
    MODEL_URL: '',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await once(server.stdout, 'data')
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1380, height: 900 } })
  page.on('dialog', async (d) => {
    console.log(d.message())
    if (
      d.type() === 'confirm' &&
      /^(Publish saved rules|Replace the published|Start the reminder experiment|Permanently stop enrollment)/.test(
        d.message(),
      )
    )
      return d.accept()
    await d.dismiss()
  })
  page.setDefaultTimeout(4000)
  page.on('pageerror', (e) => console.error(e))
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).first().click()
  await page.goto('http://127.0.0.1:44179')
  await page.locator('.metric').first().waitFor()
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW })
  await click('Open chat →')
  await click('Autopilot')
  await page.locator('.pill').filter({ hasText: 'Autopilot' }).waitFor()
  const simulate = async (text) => {
    await page.locator('[data-action=simulate] input').fill(text)
    await click('Simulate inbound')
  }
  await simulate('REORDER')
  await page.getByText(/Reply CONFIRM/).waitFor()
  await simulate('CONFIRM')
  const link = await page.locator('.chat a').getAttribute('href')
  const tab = await browser.newPage()
  await tab.goto(link)
  await tab.getByText('Decline', { exact: true }).click()
  await tab.getByText(/Payment declined/).waitFor()
  await tab.getByText('Simulate payment', { exact: true }).click()
  await tab.getByText(/Demo payment confirmed/).waitFor()
  await click('Orders')
  for (const status of ['Packed', 'Shipped', 'Delivered'])
    await click('Simulate ' + status)
  await page
    .locator('summary')
    .filter({ hasText: /SIM-.*Delivered/ })
    .first()
    .waitFor()
  await page.getByText('Fulfilled', { exact: true }).first().waitFor()
  await click('Inbox')
  await click('Take over')
  await page.locator('.pill').filter({ hasText: 'Human' }).waitFor()
  const total = await page.locator('.own').count()
  await simulate('REORDER please')
  await page.getByText('REORDER please').waitFor()
  assert.equal(await page.locator('.own').count(), total)
  await page.route(
    '**/state',
    async (route) => {
      const response = await route.fetch()
      const data = await response.json()
      delete data.products[0].units[0].price
      await route.fulfill({ json: data })
    },
    { times: 1 },
  )
  await click('Products')
  await page.getByText('Price unavailable', { exact: true }).waitFor()
  await click('Edit details')
  await page.locator('#approved').waitFor()
  await click('Cancel')
  const png = await page.locator('.unit-photo').first().screenshot()
  await click('+ Add product')
  await page.getByLabel('Product name').fill('Test supplement')
  const units = page.locator('.unit-row')
  await units.first().locator('[name=price]').fill('15000')
  await units.first().locator('[name=stock]').fill('15')
  await click('+ Add unit')
  const box = units.nth(1)
  await box.locator('[name=label]').fill('Box')
  await box.locator('[name=sachets]').fill('10')
  await box.locator('[name=price]').fill('50000')
  await box.locator('[name=stock]').fill('5')
  await box
    .locator('[type=file]')
    .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: png })
  await box.locator('img').waitFor()
  const editor = page.locator('#approved')
  await editor.fill('Verified information')
  await editor.press('Control+a')
  await page.getByRole('button', { name: 'bold', exact: true }).click()
  await editor.locator('b,strong').waitFor()
  await click('Save product')
  await page
    .getByRole('heading', { name: 'Test supplement', exact: true })
    .waitFor()
  await page.reload()
  await click('Products')
  const card = page.locator('.product-card').last()
  assert.equal(
    await card.locator('.product-copy b, .product-copy strong').innerText(),
    'Verified information',
  )
  assert.equal(await card.locator('tbody tr').count(), 2)
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await card.locator('.product-copy').isVisible())
  assert(
    await card
      .locator('.scroll')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  )
  await page.setViewportSize({ width: 1380, height: 900 })
  assert.equal(
    await page.locator('td img.unit-photo').evaluate(async (img) => {
      await img.decode()
      return img.naturalWidth > 0
    }),
    true,
  )
  await page.getByRole('button', { name: 'Edit details' }).last().click()
  assert.equal(
    await editor.locator('b,strong').innerText(),
    'Verified information',
  )
  assert.equal(await box.locator('[name=price]').inputValue(), '50000')
  assert.equal(await box.locator('[name=sachets]').inputValue(), '10')
  await page.setViewportSize({ width: 390, height: 844 })
  assert(
    await page
      .locator('dialog')
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  )
  await click('Cancel')
  await click('Inbox')
  await click('Create checkout')
  await page.locator('[name=selection]').selectOption({ index: 5 })
  await page.locator('#unit-total img').waitFor()
  assert.match(await page.locator('#unit-total').innerText(), /Rp50.000/)
  await click('Continue')
  await page
    .getByText(/Test supplement · Box × 1/)
    .first()
    .waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  for (const name of [
    'Dashboard',
    'Customers',
    'Products',
    'Orders',
    'AI Agent',
    'Automations',
    'Settings',
  ]) {
    await click(name)
    await page.getByRole('heading', { name, exact: true }).first().waitFor()
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name,
    )
  }
  const master = page.getByRole('switch', { name: 'Global Autopilot' })
  await master.click()
  await page.locator('[role=switch][aria-checked=false]').waitFor()
  await page.reload()
  await click('Autopilot off')
  assert.equal(await master.getAttribute('aria-checked'), 'false')
  await master.click()
  await page.locator('[role=switch][aria-checked=true]').waitFor()
  await click('AI Agent')
  await page.getByText(/Human Handoff & Recovery/).click()
  await page.locator('[data-action=recoverySettings] [name=idle]').fill('42')
  await click('Save recovery settings')
  await page
    .locator('[data-action=recoverySettings] [name=idle][value="42"]')
    .waitFor({ state: 'attached' })
  await page.getByText('Guardrails and escalation', { exact: true }).click()
  await page.locator('[name=topics]').fill('synthetic topic')
  await click('Save guardrails draft')
  await page.getByText('Unpublished changes', { exact: false }).last().waitFor()
  await page.getByText('Playground · compare policies', { exact: true }).click()
  await page.locator('[name=scenario]').fill('Vitamin C\nsynthetic topic')
  await click('Compare decisions')
  await page
    .locator('#comparison')
    .getByText(/Changed/)
    .first()
    .waitFor()
  assert.match(
    await page.locator('#comparison').innerText(),
    /Restricted topic/,
  )
  await click('Publish saved draft')
  await page.getByText('Version history · v2', { exact: true }).click()

  await click('Restore v1')
  await page.getByText('Version history · v3', { exact: true }).waitFor()
  await click('Muat contoh Bahasa Indonesia')
  await page.getByText('Sales playbooks (6)', { exact: true }).click()
  await page
    .locator('summary')
    .filter({ hasText: 'Membantu memilih kemasan' })
    .click()
  assert.match(
    await page.locator('[name=instructions]:visible').inputValue(),
    /hanya ada satu pilihan/,
  )
  await page.getByText('Playground · compare policies', { exact: true }).click()
  await page
    .locator('[name=scenario]')
    .fill('Saya bingung pilih kemasan\nAda harga grosir?')
  await click('Compare decisions')
  await page
    .locator('#comparison')
    .getByText(/Tim penjualan/)
    .first()
    .waitFor()
  assert.match(
    await page.locator('#comparison').innerText(),
    /hanya ada satu pilihan/,
  )
  await page.locator('#provider').selectOption('subscription')
  await click('Save settings')
  await page
    .locator('.agent-grid .pill')
    .filter({ hasText: 'subscription' })
    .waitFor()
  await click('Preview reply')
  assert((await page.locator('#prompt').inputValue()).includes('Vitamin C'))
  await page.locator('dialog [name=text]').fill('Manual reply')
  await click('Use draft')
  assert.equal(await page.locator('#answer').textContent(), 'Manual reply')
  await page.route('**/state', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      json: { ...(await response.json()), demo: false, connected: true },
    })
  })
  let polls = 0
  await page.route('**/whatsapp', (route) => {
    polls++
    return route.fulfill({
      json:
        polls === 3
          ? { state: 'open' }
          : { state: 'connecting', qr: 'data:image/png;base64,TEST' + polls },
    })
  })
  await click('Settings')
  await click('Link WhatsApp')
  for (const n of [1, 2])
    await page.locator('#connection img[src$="TEST' + n + '"]').waitFor()
  await page.getByText('WhatsApp connected', { exact: true }).waitFor()
  assert.equal(await page.locator('#connection img').count(), 0)
  await page.unroute('**/state')
  await click('Add staff')
  const userForm = page.locator('dialog form[data-action=staffAccount]')
  for (const [name, value] of Object.entries({
    name: 'Test Staff',
    username: 'staff.demo',
    phone: '620000000088',
    password: 'Only for synthetic test',
  }))
    await userForm.locator('[name=' + name + ']').fill(value)
  await click('Continue')
  await page.getByRole('cell', { name: 'staff.demo', exact: true }).waitFor()
  await click('Inbox')
  await click('Autopilot')
  await page.locator('[data-do="mode:Autopilot"].active').waitFor()
  await click('Take over')
  await page.locator('[data-do="mode:Human"].active').waitFor()
  await simulate('Test waiting queue admin BPOM')
  await page
    .locator('.bubble')
    .filter({ hasText: 'Test waiting queue' })
    .waitFor()
  await page.locator('#cs-banner .cs-wait').waitFor()
  await page
    .locator('.chat .cs-note')
    .filter({ hasText: 'Pertanyaan sertifikasi BPOM' })
    .first()
    .waitFor()
  assert.ok(
    !(await page.locator('[data-action=send] textarea').inputValue()).includes(
      'Pertanyaan sertifikasi',
    ),
  )
  await page.locator('[data-action=send] textarea').fill('Reply from test')
  await click('Send')
  await page.locator('#cs-banner .cs-wait').waitFor({ state: 'hidden' })
  await page
    .locator('.chat .cs-note')
    .filter({ hasText: 'Pertanyaan sertifikasi BPOM' })
    .first()
    .waitFor()
  await click('Lock to human')
  await page.getByText('Locked to human', { exact: true }).waitFor()
  await click('Unlock')
  await page.locator('[data-do="recoveryControl:resolve"]').click()
  await page.locator('[data-do="mode:Autopilot"].active').waitFor()
  await click('Response times')
  await page.getByText('Handoff recovery').waitFor()
  await page.getByText('Human team').waitFor()
  await page.getByText('Reply history').waitFor()
  await click('Products')
  const local = page.locator('.item-policy').last()
  await local.locator(':scope > summary').click()
  await local.getByText('Guardrails and escalation', { exact: true }).click()
  await local.locator('[name=topics]').fill('sample-only')
  await local.locator('[name=media]').fill('1')
  await local.getByText('Save guardrails draft').click()
  await local.getByText('Unpublished changes').waitFor()
  await local.getByText('Sales playbooks (0)').click()
  await local.getByText('Add a playbook').click()
  await local.locator('[name=intent]').fill('Only this product')
  await local.locator('[data-action=rule] [name=phrases]').fill('special case')
  await local.getByText('Save playbook draft').click()
  await local
    .locator('summary')
    .filter({ hasText: 'Only this product' })
    .waitFor()
  assert.equal(
    await page
      .locator('.item-policy')
      .first()
      .locator('[name=topics]')
      .inputValue(),
    '',
  )
  await local.getByText('Publish product rules').click()
  await local
    .locator('[data-action=publishProductRules] button:disabled')
    .waitFor()
  assert.equal(await local.getByText('Unpublished changes').count(), 0)
  await click('AI Agent')
  await page.getByText('Sales playbooks (6)', { exact: true }).waitFor()
  assert.equal(
    await page
      .locator('summary')
      .filter({ hasText: 'Only this product' })
      .count(),
    0,
  )
  assert.equal(
    await page
      .locator('select[name=scope] option')
      .filter({ hasText: 'Test supplement' })
      .count(),
    0,
  )
  await click('Products')
  assert.equal(
    await page.locator('[name=pdf],[data-action=importPages]').count(),
    0,
  )
  const brief = card.locator('.brief')
  await brief.locator('summary').first().click()
  await brief.getByText('Create draft').click()
  await click('Insert Bahasa Indonesia template')
  await editor.getByText('Informasi produk').waitFor()
  await editor.fill('New draft information')
  await click('Save draft')
  await brief.getByText('New draft information').waitFor()
  await card
    .locator('.product-description')
    .getByText('Verified information')
    .waitFor()
  await brief.locator('input[name=text]').fill('Harga Test supplement?')
  await brief.getByText('Test draft').click()
  await brief.locator('output').waitFor()
  const productId = await local.getAttribute('data-item')
  const imported = await page.request.post('http://127.0.0.1:44179/action', {
    headers: { origin: 'http://127.0.0.1:44179' },
    data: {
      action: 'importPages',
      productId,
      title: 'Example.pdf',
      pages: ['Example product facts Rp20.000'],
    },
  })
  assert.ok(imported.ok())
  await click('Products')
  const book = page.locator('.library').last()
  await book.locator(':scope > summary').click()
  await book.getByText('Read source').click()
  await page.locator('dialog summary').first().click()
  await page
    .locator('dialog')
    .getByText(/Example product facts/)
    .waitFor()
  await click('Close')
  await local.locator(':scope > summary').click()
  await local.getByText('Escalation priorities (0)').click()
  const header = await local
    .getByText('Escalation priorities (0)')
    .boundingBox()
  const member = await local.getByText('Add escalation').boundingBox()
  assert.ok(member.x > header.x)
  await local.getByText('Add escalation').click()
  const escalation = local.locator('[data-action=escalation]')
  await escalation.locator('[name=priority]').selectOption('urgent')
  await escalation.locator('[name=reason]').fill('Synthetic alert')
  await escalation.locator('[name=phrases]').fill('example issue')
  await escalation.locator('button').click()
  await local.getByText('Escalation priorities (1)').waitFor()
  await click('Evaluation')
  await click('New suite')
  await page.locator('dialog [name=title]').fill('Synthetic evaluation')
  await page
    .locator('dialog [name=scenarios]')
    .fill(
      JSON.stringify([
        { text: 'admin', criteria: 'Send to CS', expected: 'review' },
      ]),
    )
  await click('Continue')
  await click('Run suite')
  await page.locator('.result-case summary').first().click()
  await click('Grade response')
  await page.locator('dialog [name=grade]').selectOption('OK')
  await click('Continue')
  await page.getByText(/CS threshold met/).waitFor()
  await click('Run 100 sales cases')
  await page.getByText(/Independent CS target/).waitFor()
  assert.equal(await page.locator('.result-case').count(), 100)
  await click('Customers')
  await page.locator('#segment').selectOption({ label: 'Repeat buyer' })
  await click('Repeat buyer')
  const schedule = page.locator('dialog [data-action=schedule]').first()
  await schedule.locator('[name=time]').fill('2099-01-01T09:00')
  await schedule
    .locator('[name=source]')
    .selectOption({ label: 'Customer request' })
  await schedule.locator('button').click()
  await page
    .locator('dialog p')
    .filter({ hasText: '(Customer request)' })
    .waitFor()
  await click('Restore automatic date')
  await page.locator('dialog p').filter({ hasText: '(Automatic)' }).waitFor()
  await click('Close')
  await click('Automations')
  await page.locator('[name=stage2]').fill('18')
  await page.locator('[name=quietEnd]').fill('21')
  await click('Save automation settings')
  await page.locator('[name=stage2][value="18"]').waitFor()
  await page.locator('[data-do="toggle:1"]').click()
  await page
    .locator('[data-do="toggle:1"]')
    .filter({ hasText: 'Disable' })
    .waitFor()
  await page.getByText('Upcoming messages', { exact: true }).waitFor()
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/state')),
    click('Run now'),
  ])
  await click('Orders')
  await click('Record refund')
  await page.locator('dialog [name=reference]').fill('sample-refund')
  await page.locator('dialog [name=amount]').fill('100')
  await click('Continue')
  await page.getByText('Refunded Rp100', { exact: true }).first().waitFor()
  await click('Inbox')
  await click('Flag complaint')
  await page.getByRole('button', { name: 'Clear complaint' }).first().waitFor()
  await click('Dashboard')
  await click('Pilot report')
  await page.getByText('First to second purchase', { exact: true }).waitFor()
  await page.locator('input[name=windowDays]').fill('45')
  await click('Start pilot')
  await page.getByText('Enrolling', { exact: true }).waitFor()
  await page.getByText('45-day window', { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await click('Close enrollment')
  await page.getByText('Enrollment closed', { exact: true }).waitFor()
  await click('Settings')
  await page.getByText('Recent sensitive actions').click()
  await page.getByText('startPilot', { exact: true }).waitFor()
  await rehearse(browser)
  console.log('Browser checks passed')
} finally {
  await browser?.close()
  server.kill()
}
