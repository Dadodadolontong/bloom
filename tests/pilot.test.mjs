import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  seed,
  customer,
  order,
  day,
  fulfill,
  pay,
  reminderBatch,
  preview,
  reply,
} from '../src/core.mjs'
import { analytics } from '../src/analytics.mjs'
import { startPilot, closePilot, enroll } from '../src/pilot.mjs'
import { reconcile } from '../src/payments.mjs'

const start = Date.UTC(2026, 0, 1, 3)
function setup() {
  const s = seed(true)
  s.customers = []
  s.orders = []
  s.enabled = Array(5).fill(true)
  startPilot(s, { treatment: 80, windowDays: 60 }, start)
  function buyer(draw, age = 0) {
    const c = customer(s, 'Synthetic buyer', 'test-' + s.customers.length)
    c.mode = 'Autopilot'
    c.consent = true
    const o = buy(c, age)
    enroll(s, o, () => draw)
    return c
  }
  function buy(c, offset, p = 0) {
    const o = order(s, c, p, 1)
    o.at = start + offset * day
    pay(s, o, o.at)
    fulfill(o, o.at)
    return o
  }
  return { s, buyer, buy }
}
test('fixed-window results include the boundary and exclude immature, cancelled, duplicate and refunded orders', () => {
  const { s, buyer, buy } = setup()
  const a = buyer(0.1),
    b = buyer(0.4),
    c = buyer(0.8),
    d = buyer(0.95)
  const immature = buyer(0.2, 40)
  buy(immature, 45)
  const second = buy(a, 60)
  second.refundAmount = 50000
  s.orders.push({ ...second })
  buy(b, 61)
  buy(b, 30).cancelled = true
  buy(c, 12, 1)
  buy(c, 30)
  buy(d, 35).refunded = start + 36 * day
  a.chat.push({ complaint: true, at: start + day })
  b.consentHistory = [{ enabled: false, at: start + 2 * day }]
  c.waiting = { assigned: start + day }
  const r = analytics(s, 7, start + 70 * day)
  assert.equal(r.overall.mature, 4)
  assert.equal(r.overall.waiting, 1)
  assert.equal(r.treatment.rate, 0.5)
  assert.equal(r.treatment.revenue, 100000)
  assert.equal(r.treatment.perBuyer, 50000)
  assert.equal(r.treatment.complaints, 1)
  assert.equal(r.treatment.optOuts, 1)
  assert.equal(r.control.rate, 0.5)
  assert.equal(r.control.unanswered, 1)
  assert.equal(r.control.revenue, 360000)
  assert.equal(r.incremental, -130000)
  assert.equal(r.lift, 0)
  assert.equal(r.average, null)
})
test('control customers can ask questions but receive no scheduled messages, even after reload or closing enrollment early', async () => {
  const { s, buyer, buy } = setup()
  const c = buyer(0.99)
  const first = s.orders[0]
  enroll(s, first, () => 0)
  assert.equal(s.pilot.members[c.id].arm, 'Control')
  assert.ok((await reply(s, c, 'price Vitamin C')).text)
  closePilot(s, start + day)
  const copy = JSON.parse(JSON.stringify(s))
  for (const d of [3, 23, 30, 37, 60]) {
    const now = start + d * day
    assert.deepEqual(reminderBatch(copy, copy.customers[0], now), [])
    assert.equal(
      preview(copy, copy.customers[0], now)[0].reason,
      'Control group',
    )
  }
  const other = buyer(0.3, 2)
  assert.equal(s.pilot.members[other.id], undefined)
  first.refunded = start + 2 * day
  buy(c, 12)
  assert.equal(analytics(s, 30, start + 100 * day).control.excluded, 1)
  assert.throws(() => startPilot(s, { windowDays: 10, treatment: 90 }))
})
test('only consenting first-time verified payments enroll and reversals cannot rerandomize a customer', () => {
  const { s, buy } = setup()
  const c = customer(s, 'Sample', 'sample')
  c.consent = true
  const o = order(s, c, 0, 1)
  const event = { status: 'paid', total: o.total, currency: 'IDR' }
  reconcile(s, o, event, 'Gateway', start)
  const member = structuredClone(s.pilot.members[c.id])
  assert.ok(['Treatment', 'Control'].includes(member.arm))
  reconcile(s, o, event, 'Gateway', start + day)
  enroll(s, buy(c, 20))
  assert.deepEqual(s.pilot.members[c.id], member)
  const other = customer(s, 'Other', 'other')
  enroll(s, buy(other, 2))
  assert.equal(s.pilot.members[other.id], undefined)
  assert.throws(() => startPilot({}, { windowDays: -1, treatment: 100 }))
})
test('period metrics attribute a payment only to the latest matching tracked reminder', () => {
  const { s, buyer, buy } = setup()
  const c = buyer(0.2)
  const o = buy(c, 21)
  o.url = 'https://example.invalid'
  o.refundAmount = 50000
  c.chat = [16, 18, 19, 28].map((d) => ({
    at: start + d * day,
    reminder: true,
    status: 'Submitted',
    products: [d === 19 ? 1 : 0],
  }))
  c.consentHistory = [{ enabled: false, at: start + 22 * day }]
  const r = analytics(s, 20, start + 30 * day)
  assert.equal(r.attempts, 3)
  assert.equal(analytics(s, 7, start + 30 * day).attempts, 2)
  assert.equal(r.converted, 1)
  assert.equal(r.recipients, 1)
  assert.equal(r.optOuts, 1)
  assert.equal(r.repeatRevenue, 100000)
  assert.equal(r.completed, 1)
  assert.equal(r.averageDays, 21)
  assert.equal(r.lift, null)
})

test('four mature buyers yield 50% versus zero and reversal clears repeat revenue', () => {
  const { s, buyer } = setup()
  const a = buyer(0.1)
  buyer(0.2)
  const control = buyer(0.9)
  buyer(0.95)
  const now = start + 61 * day
  assert.equal(reminderBatch(s, control, start + 30 * day).length, 0)
  assert.equal(reminderBatch(s, a, start + 30 * day).length, 1)
  const o = order(s, a, 3, 1)
  o.at = start + 31 * day
  const event = {
    total: 120000,
    currency: 'IDR',
    status: 'paid',
    reference: 'repeat',
  }
  for (let i = 0; i < 2; i++) reconcile(s, o, event, 'Gateway', o.at)
  function check(rate, perBuyer) {
    const { treatment, control } = analytics(s, 90, now)
    assert.deepEqual(
      [treatment.rate, treatment.perBuyer, control.rate, control.perBuyer],
      [rate, perBuyer, 0, 0],
    )
  }
  check(0.5, 60000)
  reconcile(
    s,
    o,
    { ...event, status: 'refund', reference: 'reverse', amount: 120000 },
    'Gateway',
    o.at + day,
  )
  check(0, 0)
})
