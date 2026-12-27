import { test } from 'node:test'
import assert from 'node:assert/strict'
import { benchmark } from '../src/benchmark.mjs'
import { score } from '../src/evaluation.mjs'
import { seed, reply, order, pay, customer } from '../src/core.mjs'
test('offline cases keep independent review pending', async () => {
  const run = await benchmark()
  assert.equal(run.results.length, 100)
  assert.deepEqual(
    run.results.filter((x) => x.verdict !== 'Matched').map((x) => x.number),
    Array.from({ length: 15 }, (_, i) => i + 86),
  )
  assert.ok(run.results.every((x) => !x.review))
  const b = { runId: run.id, number: 1, grade: 'OK' }
  assert.throws(() => score({ runs: [run] }, b, { role: 'admin' }), /CS/)
  score({ runs: [run] }, b, { role: 'cs', name: 'Tester' })
  assert.equal(run.results[0].review.by, 'Tester')
})
test('reorders ignore unpaid carts and re-quote changed prices before checkout', async () => {
  const s = seed(true),
    c = customer(s, 'Tester', '000')
  const o = order(s, c, 0, 2)
  pay(s, o)
  order(s, c, 1, 3)
  c.cart = (await reply(s, c, 'pesan lagi')).cart
  assert.equal(c.cart.q, 2)
  const unit = s.products[0].units[0]
  unit.price++
  c.cart = (await reply(s, c, 'SETUJU')).cart
  assert.equal(c.cart.price, unit.price)
  assert.ok((await reply(s, c, 'CONFIRM')).checkout)
  unit.stock = 0
  assert.ok(!(await reply(s, c, 'CONFIRM')).checkout)
})
test('sold-out packs and incomparable units never win best value', async () => {
  const s = seed(true),
    c = s.customers[0]
  s.products[0].units = [
    { label: 'Box', price: 100, stock: 2, quantity: 5, base: 'ml' },
    { label: 'Mini', price: 90, stock: 2, quantity: 2, base: 'sachet' },
    { label: 'Gone', price: 1, stock: 0 },
  ]
  const r = await reply(s, c, 'Vitamin C best value')
  assert.match(r.text, /Mini.*No comparable/)
  assert.doesNotMatch(r.text, /Gone/)
})
