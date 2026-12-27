import { fork } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'

export async function rehearse(browser) {
  const origin = 'http://127.0.0.1:44185'
  const server = fork('tests/demo-clock.mjs', [], {
    env: {
      ...process.env,
      LIVE: '0',
      DB_FILE: ':memory:',
      PORT: '44185',
      ADMIN_PASSWORD: '',
      MODEL_URL: '',
    },
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  })
  try {
    await once(server.stdout, 'data')
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const post = async (path, data = {}) => {
      const r = await page.request.post(origin + '/' + path, {
        headers: { origin },
        data,
      })
      assert.ok(r.ok(), await r.text())
      return r.json()
    }
    await post('action', {
      action: 'add',
      phone: '620000000001',
      name: 'Rehearsal',
    })
    const state = () => post('state')
    const id = (await state()).customers.find((c) => c.name === 'Rehearsal').id
    const buyer = async () => (await state()).customers.find((c) => c.id === id)
    const action = (action, fields = {}) =>
      post('action', { action, id, ...fields })
    const say = (text) => action('simulate', { text })
    const advance = async (days) => {
      const result = once(server, 'message')
      server.send(days)
      const [time] = await result
      await page.clock.setFixedTime(new Date(time))
    }
    await action('mode', { mode: 'Autopilot' })
    await action('consent')
    await action('toggle', { k: 1 })
    const purchase = async (text) => {
      await say(text)
      assert.match((await buyer()).chat.at(-1).text, /Reply CONFIRM/)
      await say('CONFIRM')
      const order = (await state()).orders[0]
      assert.equal(order.customer, id)
      await page.goto(order.url)
      await page.getByText('Simulate payment', { exact: true }).click()
      await page.getByText(/Demo payment confirmed/).waitFor()
      return order.id
    }
    const first = await purchase('BUY Vitamin C')
    await page.goto(origin)
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).first().click()
    await click('Orders')
    for (const status of ['Packed', 'Shipped', 'Failed'])
      await click('Simulate ' + status)
    await page.getByText('Simulate Retry').waitFor()
    assert.ok((await buyer()).recovery.lock)
    await action('send', { text: 'We will retry delivery.' })
    await advance(2)
    assert.equal((await buyer()).mode, 'Human')
    for (const status of ['Retry', 'Shipped', 'Delivered'])
      await click('Simulate ' + status)
    await page
      .locator('summary')
      .filter({ hasText: /SIM-.*Delivered/ })
      .first()
      .waitFor()
    await action('recoveryControl', { mode: 'unlock' })
    await action('send', { text: 'Delivery confirmed.' })
    await action('recoveryControl', { mode: 'resolve' })
    await advance(31)
    await say('LATER')
    assert.ok((await buyer()).pause)
    await action('run')
    assert.ok(!(await buyer()).chat.some((m) => m.reminder))
    await advance(8)
    await action('run')
    assert.match((await buyer()).chat.at(-1).text, /Running low/)
    await say('Too expensive')
    assert.match((await buyer()).chat.at(-1).text, /150.000.*LATER/)
    await say('LATER')
    assert.ok((await buyer()).pause)
    const repeat = await purchase('REORDER')
    assert.notEqual(first, repeat)
    assert.equal(
      (await state()).orders.filter((o) => o.customer === id && o.paid).length,
      2,
    )
    await say('STOP')
    assert.equal((await buyer()).consent, false)
    await action('product', {
      name: 'Sample',
      info: 'Test packs',
      units: ['Mini', 'Box'].map((label, i) => ({
        label,
        price: i ? 90000 : 30000,
        days: 20,
        stock: 5,
      })),
    })
    await say('BUY Sample Box')
    await say('Kemahalan')
    assert.match((await buyer()).chat.at(-1).text, /Mini.*30.000/)
    await purchase('BUY Sample Mini')
    assert.equal((await state()).orders[0].total, 30000)
    await page.goto(origin)
    await click('Orders')
    const ids = (await state()).orders
      .filter((o) => o.customer === id)
      .map((o) => o.id)
    const control = (cmd, key) =>
      page.locator('[data-do="' + cmd + ':' + key + '"]')
    await control('addressDialog', ids[0]).click()
    await page.locator('dialog [name=address]').fill('Synthetic Lane 17')
    await click('Continue')
    await page.getByText(/Ship to · Synthetic Lane 17/).waitFor()
    for (const [i, resolution] of ['Replace', 'Refund', 'Close'].entries()) {
      const key = ids[i]
      const ship = async (status) =>
        page
          .locator('[data-do^="shipment:' + key + ':' + status + ':"]')
          .click()
      if (i !== 2) {
        await ship('Packed')
        await ship('Shipped')
      }
      await ship('Returned')
      await control('returnDialog', key).click()
      await page.locator('dialog [name=resolution]').selectOption(resolution)
      await page.locator('dialog [name=reason]').fill('Synthetic return')
      if (i === 2)
        await page.locator('dialog [name=decision]').selectOption('Skip')
      await click('Continue')
      await control('returnDialog', key).waitFor({ state: 'detached' })
      if (i === 0) {
        await ship('Packed')
        await ship('Shipped')
        await ship('Delivered')
        await page
          .locator('summary')
          .filter({ hasText: new RegExp(key + '-R.*Delivered') })
          .waitFor()
      }
      const updated = (await state()).orders.find((o) => o.id === key)
      assert.equal(
        updated.shipment.status,
        ['Delivered', 'Refunded', 'Closed'][i],
      )
    }
    await action('add', { phone: '620000000002', name: 'Other buyer' })
    const other = (await state()).customers.find(
      (c) => c.name === 'Other buyer',
    )
    await action('mode', { id: other.id, mode: 'Autopilot' })
    await action('simulate', { id: other.id, text: 'Tracking SIM-' + ids[0] })
    const answer = (await state()).customers
      .find((c) => c.id === other.id)
      .chat.at(-1).text
    assert.match(answer, /confirm your tracking/)
    assert.ok(!answer.includes(ids[0]))
    await click('Rehearsal')
    await click('Controlled pilot')
    await page.getByText(/4 synthetic buyers/).waitFor()
    const step = async (cmd) => {
      const before = await page
        .locator('[data-version]')
        .getAttribute('data-version')
      await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/action')),
        page.locator('[data-do="rehearse:' + cmd + '"]').click(),
      ])
      await page
        .locator('[data-version="' + before + '"]')
        .waitFor({ state: 'detached' })
    }
    for (const cmd of [
      'quote',
      'confirm',
      'pay',
      'deliver',
      'next',
      'snooze',
      'next',
      'next',
      'repeat',
      'second',
      'replay',
    ])
      await step(cmd)
    await page.locator('#labDays').fill('32')
    await step('advance')
    const treatment = page.locator('tr').filter({ hasText: 'Treatment' }).last()
    await treatment.getByText('50%', { exact: true }).waitFor()
    await treatment.getByText('Rp60.000', { exact: true }).waitFor()
    await page.getByText(/1 within seven days of a matching reminder/).waitFor()
    await step('reproduce')
    await step('refund')
    await treatment.getByText('0%', { exact: true }).waitFor()
    await click('Save for review')
    await page.getByText('Captured', { exact: true }).waitFor()
    await page.close()
    console.log('Repeat purchase rehearsal passed')
  } finally {
    server.kill()
  }
}
