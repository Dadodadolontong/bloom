import test from 'node:test'
import assert from 'node:assert/strict'
import { seed, reply, order, pay, fulfill, due, day } from '../src/core.mjs'
test('blocks reminders on takeover, opt-out, snooze and duplicate attempts', () => {
  const s = seed(true),
    c = s.customers[0]
  const check = () => due(s, c).ready
  c.mode = 'Autopilot'
  assert(check())
  s.globalAutopilot = false
  assert(!check())
  s.globalAutopilot = true
  assert(check())
  c.mode = 'Human'
  assert(!check())
  c.mode = 'Autopilot'
  c.consent = false
  assert(!check())
  c.consent = true
  c.pause = Date.now() + day
  assert(!check())
  c.pause = 0
  due(s, c).o.sent.push(1)
  assert(!check())
})
test('payment replay preserves date and fulfillment starts a quantity-adjusted cycle', () => {
  const s = seed(true),
    c = s.customers[0],
    o = order(s, c, 0, 2)
  o.url = 'demo'
  const now = Date.now()
  assert.equal(due(s, c, now + 2 * day).kind, 2)
  assert.throws(() => fulfill(o))
  pay(s, o, now)
  pay(s, o, now + day)
  assert.equal(o.paid, now)
  fulfill(o, now)
  assert.equal(due(s, c, now + 4 * day).kind, 0)
  assert.equal(due(s, c, now + 54 * day).kind, 1)
  assert.equal(due(s, c).date, now + 60 * day)
  assert.throws(() => order(s, c, 0, 200))
})
test('requests explicit confirmation and blocks changes to the quoted price', async () => {
  const s = seed(true),
    c = s.customers[0]
  c.cart = (await reply(s, c, 'buy 2 bottles')).cart
  assert.equal(c.cart.q, 2)
  assert.equal((await reply(s, c, 'CONFIRM')).checkout, true)
  s.products[0].units[0].price++
  assert(!(await reply(s, c, 'CONFIRM')).checkout)
})
test('escalates medical and human requests before sales scripts', async () => {
  const s = seed(true),
    c = s.customers[0]
  for (const t of [
    'Human please',
    'Is Vitamin C safe during pregnancy?',
    'staff later',
    'dosage for a child',
  ])
    assert((await reply(s, c, t)).human)
  assert((await reply(s, c, 'STOP')).stop)
})
