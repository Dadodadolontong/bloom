import test from 'node:test'
import assert from 'node:assert/strict'
import {
  day,
  seed,
  customer,
  order,
  pay,
  fulfill,
  purchaseProfile,
  schedules,
  reminderBatch,
  setReminder,
} from '../src/core.mjs'

function fixture() {
  const s = seed(true)
  const c = customer(s, 'Synthetic Buyer', 'demo-sprint')
  c.mode = 'Autopilot'
  c.consent = true
  s.enabled = [true, true, true]
  function buy(p, d, q = 1) {
    const o = order(s, c, p, q)
    o.at = d * day
    pay(s, o, o.at)
    fulfill(o, o.at)
    return o
  }
  return { s, c, buy }
}

test('an early refill carries unused supply forward and only replaces its own schedule', () => {
  const { s, c, buy } = fixture()
  const first = buy(0, 1)
  buy(1, 2)
  buy(2, 3)
  setReminder(s, c, first, 20 * day, 'Customer request', 4 * day)
  s.products[0].units[0].days = 10
  buy(0, 10, 2)
  const rows = schedules(s, c, 11 * day)
  assert.deepEqual(
    rows.map((x) => [x.o.p, x.date / day]),
    [
      [1, 32],
      [2, 33],
      [0, 51],
    ],
  )
  assert.equal(rows[2].contact, 44 * day)
  assert.throws(() => setReminder(s, c, first, null, null, 12 * day))
  assert.deepEqual(
    reminderBatch(s, c, 30 * day).map((x) => x.o.p),
    [1, 2],
  )
})
test('requested dates respect consent and stock, can be reset and do not shift depletion', () => {
  const { s, c, buy } = fixture()
  const o = buy(0, 1)
  o.sent.push(1)
  setReminder(s, c, o, 38 * day, 'Staff', 30 * day)
  assert.equal(reminderBatch(s, c, 37 * day).length, 0)
  assert.equal(reminderBatch(s, c, 38 * day)[0].date, 31 * day)
  c.consent = false
  assert.equal(reminderBatch(s, c, 38 * day).length, 0)
  c.consent = true
  s.products[0].units[0].stock = 0
  assert.equal(reminderBatch(s, c, 38 * day).length, 0)
  setReminder(s, c, o, null, null, 30 * day)
  assert.equal(schedules(s, c, 30 * day)[0].contact, 24 * day)
  assert.throws(() => setReminder(s, c, o, 20 * day, 'Staff', 30 * day))
})
test('customer metrics exclude full refunds and cancellations and distinguish inactivity from buyer type', () => {
  const { s, c, buy } = fixture()
  const profile = () => purchaseProfile(s, c, 100 * day)
  assert.equal(profile().segment, 'New lead')
  const first = buy(0, 1)
  buy(1, 3).refunded = 4 * day
  buy(2, 4).cancelled = true
  assert.equal(profile().segment, 'First-time buyer')
  const next = buy(0, 15, 2)
  const link = order(s, c, 3, 1)
  link.url = 'https://example.org'
  assert.equal(profile().segment, 'Repeat buyer')
  assert.equal(profile().total, first.total + next.total)
  assert.equal(profile().average, 225000)
  assert.equal(profile().interval, 14)
  assert.deepEqual(profile().frequent, [[0, 2]])
  assert.deepEqual(profile().links, [link])
  assert.equal(profile().inactive, false)
  s.inactiveDays = 85
  assert.equal(profile().inactive, true)
  assert.equal(schedules(s, c).length, 2)
})
test('a paid reorder awaiting fulfillment blocks obsolete reminders for that product only', () => {
  const { s, c, buy } = fixture()
  buy(0, 1)
  buy(1, 1)
  const o = order(s, c, 0, 1)
  pay(s, o, 27 * day)
  assert.deepEqual(
    reminderBatch(s, c, 28 * day).map((x) => x.o.p),
    [1],
  )
})
