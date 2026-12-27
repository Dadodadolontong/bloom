import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  simulateShipment,
  schedules,
  seed,
  customer,
  order,
  day,
  fulfill,
  reminderBatch,
  preview,
  purchaseProfile,
} from '../src/core.mjs'
import { defaults, settings, blocked, channel } from '../src/automation.mjs'
import {
  simulateCheckout,
  reserve,
  expire,
  reconcile,
  balance,
  closeCheckout,
} from '../src/payments.mjs'

const start = Date.UTC(2026, 0, 1, 3)
const hour = day / 24
function fixture(paid = true) {
  const s = seed(true),
    c = customer(s, 'Sample buyer', 'sample'),
    unit = s.products[0].units[0]
  s.enabled = Array(5).fill(true)
  s.automation = structuredClone(defaults)
  c.consent = true
  c.mode = 'Autopilot'
  const o = order(s, c, 0, 1)
  o.at = start
  o.url = 'https://example.invalid/checkout'
  reserve(s, o)
  const payment = {
    status: 'paid',
    total: o.total,
    currency: 'IDR',
    reference: 'p1',
  }
  if (paid) {
    reconcile(s, o, payment, 'Gateway', start)
    fulfill(o, start)
  }
  return { s, c, o, unit, payment }
}
test('timing settings reject conflicting stages and invalid limits', () => {
  const input = {
    ...defaults,
    stage0: 2,
    stage1: 4,
    stage2: 12,
    stage3: 0,
    stage4: 3,
  }
  assert.deepEqual(settings(input).timing, [2, 4, 12, 0, 3])
  for (const changes of [
    { stage3: 3 },
    { stage2: 48 },
    { daily: 4 },
    { weekly: 0 },
    { quietEnd: 24 },
    { expiry: 1 },
    { stage0: 1.5 },
  ])
    assert.throws(() => settings({ ...input, ...changes }))
})
test('preview and dispatch skip stale stages and never replay an attempted stage', () => {
  const { s, c, o, unit } = fixture()
  const batch = (d) => reminderBatch(s, c, start + d * day)
  assert.deepEqual(
    preview(s, c, start).map((x) => x.kind),
    [0, 1, 3, 4],
  )
  for (const [d, k] of [
    [3, 0],
    [23, 1],
    [30, 3],
    [37, 4],
  ]) {
    assert.equal(batch(d)[0].kind, k)
    o.sent.push(k)
    assert.deepEqual(batch(d), [])
  }
  o.sent = []
  assert.deepEqual(
    batch(39).map((x) => x.kind),
    [4],
  )
  unit.stock = 0
  assert.deepEqual(batch(39), [])
  unit.stock = 1
  c.mode = 'Human'
  assert.deepEqual(batch(39), [])
  c.mode = 'Autopilot'
  c.consent = false
  assert.deepEqual(batch(39), [])
})
test('Jakarta quiet hours and rolling limits include unconfirmed attempts', () => {
  const { s, c } = fixture()
  assert.equal(blocked(s, c, start + 11 * hour), 'Quiet hours')
  assert.equal(blocked(s, c, start + 20 * hour), 'Quiet hours')
  assert.equal(blocked(s, c, start + 21 * hour), '')
  c.chat = [1, 2, 3].map((d) => ({
    at: start - d * day,
    reminder: true,
    status: 'Unconfirmed',
  }))
  assert.equal(blocked(s, c, start), 'Weekly limit')
  c.chat[0].at++
  assert.equal(blocked(s, c, start), 'Daily limit')
  assert.equal(blocked(s, c, start + 7 * day), '')
})
test('live session requires recent inbound time or a configured template', () => {
  const { c, s } = fixture()
  const policy = { allowed: true, templates: [] }
  const now = start + 3 * day
  c.sessionAt = now - day
  assert.deepEqual(reminderBatch(s, c, now, policy), [])
  policy.templates[0] = true
  assert.equal(reminderBatch(s, c, now, policy)[0].route, 'Template')
  c.sessionAt++
  assert.equal(channel(c, 0, policy, now), 'Session')
  policy.allowed = false
  assert.deepEqual(reminderBatch(s, c, now, policy), [])
})
test('expired checkout restores inventory once and holds late payment for verification', () => {
  const { s, c, o, unit, payment } = fixture(false)
  const stock = unit.stock
  assert.equal(reminderBatch(s, c, start + day)[0].kind, 2)
  expire(s, start + 2 * day)
  expire(s, start + 3 * day)
  assert.equal(unit.stock, stock + 1)
  assert.deepEqual(reminderBatch(s, c, start + 3 * day), [])
  reconcile(s, o, payment)
  reconcile(s, o, payment)
  assert.equal(o.review, 'p1')
  assert.ok(!o.paid)
  assert.throws(() =>
    reconcile(s, o, { ...payment, reference: 'other' }, 'admin'),
  )
  reconcile(s, o, payment, 'admin')
  assert.ok(o.paid)
  assert.equal(unit.stock, stock)
  assert.deepEqual(
    o.audit.map((x) => x.type),
    ['Expired', 'Late payment', 'Payment'],
  )
  assert.throws(() => closeCheckout(s, o, 'Cancelled', 'admin'))
})
test('partial refunds change net revenue and cumulative full refund restocks unshipped units once', () => {
  const { s, c, o, unit, payment } = fixture(false)
  const stock = unit.stock
  reconcile(s, o, payment, 'admin')
  const part = { ...payment, status: 'refund', reference: 'r1', amount: 100 }
  reconcile(s, o, part)
  reconcile(s, o, part)
  assert.equal(purchaseProfile(s, c).total, o.total - 100)
  assert.equal(unit.stock, stock)
  assert.throws(() => reconcile(s, o, { ...part, amount: 101 }))
  assert.throws(() =>
    reconcile(s, o, { ...part, reference: 'r2', amount: o.total }),
  )
  const rest = { ...part, reference: 'r2', amount: balance(o) }
  reconcile(s, o, rest)
  reconcile(s, o, rest)
  assert.equal(balance(o), 0)
  assert.equal(unit.stock, stock + 1)
  assert.equal(purchaseProfile(s, c).count, 0)
  assert.throws(() => fulfill(o))
})
test('fulfilled refunds restock only when returned and legacy live links require review', () => {
  for (const restock of [false, true]) {
    const { s, o, unit, payment } = fixture()
    const stock = unit.stock
    reconcile(s, o, {
      ...payment,
      status: 'refund',
      amount: o.total,
      reference: 'return',
      restock,
    })
    assert.equal(unit.stock, stock + Number(restock))
  }
  const { s, o, c } = fixture(false)
  s.demo = false
  delete o.expiresAt
  expire(s, start + 40 * day)
  assert.equal(o.legacyHold, true)
  assert.deepEqual(preview(s, c, start + 40 * day), [])
  closeCheckout(s, o, 'Cancelled', 'admin')
  assert.throws(() => closeCheckout(s, o, 'Cancelled', 'admin'))
})

test('demo declines retry safely and closed links hold late payments', () => {
  const { s, o, unit } = fixture(false)
  const run = (event) => simulateCheckout(s, o, event, start)
  run('decline')
  assert.throws(() => run('mismatch'), /Invalid payment/)
  assert.ok(!o.paid)
  run('pay')
  run('pay')
  assert.equal(o.audit.filter((x) => x.type === 'Payment').length, 1)
  const stock = unit.stock
  const refund = {
    status: 'refund',
    total: o.total,
    currency: 'IDR',
    amount: o.total,
    reference: 'full',
  }
  reconcile(s, o, refund)
  reconcile(s, o, refund)
  assert.equal(unit.stock, stock + 1)
  for (const event of ['cancel', 'expire']) {
    const f = fixture(false)
    simulateCheckout(f.s, f.o, event)
    simulateCheckout(f.s, f.o, 'pay')
    assert.ok(f.o.review && !f.o.paid)
  }
  s.demo = false
  assert.throws(() => run('pay'), /Demo only/)
})

test('shipment retries preserve one delivery and returns hold reminders without refunding', () => {
  const { s, c, o, unit, payment } = fixture(false)
  const step = (status, version) =>
    simulateShipment(s, o, status, version, start + version + 1)
  assert.throws(() => step('Packed', 0))
  reconcile(s, o, payment, 'Gateway', start)
  step('Packed', 0)
  step('Shipped', 1)
  assert.equal(step('Failed', 2), true)
  assert.throws(() => step('Failed', 2))
  assert.ok(!o.fulfilled)
  step('Retry', 3)
  step('Shipped', 4)
  assert.throws(() => step('Delivered', 2))
  step('Delivered', 5)
  assert.throws(() => step('Delivered', 5))
  assert.equal(o.fulfilled, start + 6)
  assert.equal(schedules(s, c)[0].date, o.fulfilled + o.days * day)
  assert.equal(step('Returned', 6), true)
  assert.ok(!o.refunded)
  assert.equal(schedules(s, c)[0].shipmentHold, true)
  assert.deepEqual(reminderBatch(s, c, start + 90 * day), [])
  const stock = unit.stock
  reconcile(s, o, {
    ...payment,
    status: 'refund',
    amount: o.total,
    reference: 'r',
  })
  assert.equal(unit.stock, stock)
  s.demo = false
  assert.throws(() => step('Packed', 0), /Demo only/)
})
