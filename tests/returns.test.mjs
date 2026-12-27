import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  seed,
  order,
  pay,
  simulateShipment,
  customer,
  day,
  schedules,
  reply,
} from '../src/core.mjs'
import { resolveReturn, correctAddress } from '../src/returns.mjs'
import { buyerFunnel } from '../src/analytics.mjs'

function setup() {
  const s = seed(true)
  s.orders = []
  const c = customer(s, 'Test', 'test')
  const o = order(s, c, 0, 1)
  o.at = 1
  o.url = 'demo'
  pay(s, o, 2)
  const step = (status, at) =>
    simulateShipment(s, o, status, o.shipment?.events.length ?? 0, at)
  correctAddress(s, o, { address: 'Demo 123', version: 0 }, 'Tester', 2)
  assert.throws(() =>
    correctAddress(s, o, { address: 'Old', version: 0 }, 'Tester'),
  )
  step('Packed', 3)
  step('Shipped', 4)
  assert.throws(() =>
    correctAddress(s, o, { address: 'After', version: 1 }, 'Tester'),
  )
  step('Delivered', 5)
  step('Returned', 6)
  return { s, o, c, step, unit: s.products[0].units[0] }
}
for (const resolution of ['Refund', 'Replace', 'Close'])
  test(resolution + ' is idempotent under stale return actions', () => {
    const { s, o, c, step, unit } = setup()
    const before = unit.stock
    const b = {
      resolution,
      version: 4,
      reason: 'Sample return',
      decision: 'Skip',
      restock: 'on',
    }
    const run = () => resolveReturn(s, o, b, 'Tester', 7)
    run()
    assert.throws(run)
    assert.equal(unit.stock, before + (resolution === 'Replace' ? 0 : 1))
    assert.equal(s.orders.length, 1)
    assert.equal(!!o.refunded, resolution === 'Refund')
    if (resolution === 'Replace') {
      assert.equal(schedules(s, c)[0].date, undefined)
      step('Packed', 8)
      step('Shipped', 9)
      step('Delivered', 10)
      assert.equal(schedules(s, c)[0].date, 10 + 30 * day)
      assert.equal(o.originalDelivery, 5)
      assert.equal(buyerFunnel(s, 30, 11).repeat, 0)
      assert.throws(() => step('Delivered', 11))
    } else assert.equal(schedules(s, c).length, 0)
  })
test('closure can resume a delivered order only with a documented decision', () => {
  const { s, o, c } = setup()
  const b = {
    resolution: 'Close',
    version: 4,
    reason: 'Customer keeping remaining supply',
  }
  assert.throws(() => resolveReturn(s, o, b, 'Tester', 7))
  assert.throws(() =>
    resolveReturn(s, o, { ...b, decision: 'Resume', reason: '' }, 'Tester', 7),
  )
  resolveReturn(s, o, { ...b, decision: 'Resume' }, 'Tester', 7)
  const [row] = schedules(s, c)
  assert.equal(row.shipmentHold, false)
  assert.equal(row.date, 5 + 30 * day)
})
test('tracking references and ambiguous matches stay customer scoped', async () => {
  const { s, o, c } = setup()
  const other = s.customers[0]
  assert.ok(
    !(await reply(s, other, 'Track ' + o.shipment.tracking)).text.includes(
      o.shipment.tracking,
    ),
  )
  s.orders.push({ ...o, shipment: { tracking: 'SIM-2', status: 'Packed' } })
  assert.match((await reply(s, c, 'Cek resi')).text, /konfirmasi/)
  assert.match((await reply(s, c, 'Cek resi SIM-2')).text, /Packed/)
})
test('inbound repeats count without reminders and refunds reconcile buyer totals', () => {
  const { s, o, c } = setup()
  const repeat = order(s, c, 0, 1)
  repeat.url = 'demo'
  repeat.at = 10
  pay(s, repeat, 11)
  const f = () => buyerFunnel(s, 90, 20)
  assert.equal(f().inbound, 1)
  assert.equal(f().attributed, 0)
  c.chat.push({ reminder: true, status: 'Simulated', at: 8, products: [o.p] })
  assert.equal(f().attributed, 1)
  repeat.refunded = 15
  assert.equal(f().repeat, 0)
})
