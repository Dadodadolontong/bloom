import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  seed,
  money,
  migrateUnits,
  order,
  customer,
  reply,
  pay,
  fulfill,
  due,
  day,
} from '../src/core.mjs'
import { saveProduct, legacyProduct } from '../src/catalog.mjs'
import { context } from '../src/agent.mjs'
const product = {
  name: 'Example C',
  rich: '<b>Approved</b><ul><li>No sugar</li></ul>',
  units: [
    { label: 'Bottle', stock: 9, days: 15, price: 100 },
    { label: 'Box', stock: 4, days: 45, price: 250 },
  ],
}
test('older product pages can format a price without overwriting selling units', () => {
  const s = seed(false)
  const p = saveProduct(s, product)
  assert.equal(legacyProduct(p).price.toLocaleString('id-ID'), '100')
  assert.throws(
    () =>
      saveProduct(s, {
        index: 0,
        name: p.name,
        price: 100,
        days: 15,
        stock: 9,
        info: p.info,
      }),
    /Reload/,
  )
  assert.equal(p.units.length, 2)
  delete p.units[0].price
  assert.equal(money(p.units[0].price), 'Price unavailable')
  assert.throws(() => order(s, { id: 'example' }, 0, 1, p.units[0].id))
})
test('migrates legacy bottles and preserves paid totals and cart references', () => {
  const s = seed(false)
  s.products.push({
    name: 'Legacy',
    price: 300,
    stock: 8,
    days: 10,
    info: 'example',
  })
  const c = customer(s, 'Synthetic', '000')
  c.cart = { p: 0, q: 1, price: 300 }
  s.orders.push({
    customer: c.id,
    p: 0,
    q: 2,
    total: 400,
    paid: 1,
    fulfilled: 1,
    sent: [],
  })
  migrateUnits(migrateUnits(s))
  assert.equal(s.orders[0].unitPrice, 200)
  assert.equal(s.products[0].units[0].stock, 8)
  assert.equal(c.cart.unitId, 'bottle')
  assert.equal(due(s, c).date, 1 + 20 * day)
})
test('asks for a unit, confirms the chosen price, reserves only that unit and remembers the purchase', async () => {
  const s = seed(false),
    c = customer(s, 'Synthetic', '000')
  s.agent = { language: 'English', tone: 'friendly' }
  const p = saveProduct(s, product)
  const result = await reply(s, c, 'Buy Example C')
  assert(result.chooseUnit)
  assert.match(result.text, /Box Rp250/)
  c.choosing = result.p
  c.cart = (await reply(s, c, '2 boxes')).cart
  assert.equal(c.cart.price, 250)
  const confirmation = await reply(s, c, 'confirm')
  assert(confirmation.checkout)
  const o = order(s, c, confirmation.p, confirmation.q, confirmation.unitId)
  delete c.cart
  delete c.choosing
  assert.equal(o.total, 500)
  assert.deepEqual(
    p.units.map((u) => u.stock),
    [9, 2],
  )
  assert.throws(() => order(s, c, 0, 1))
  assert.throws(() => order(s, c, 0, 3, p.units[1].id))
  assert.throws(
    () => saveProduct(s, { ...p, index: 0, units: p.units.slice(0, 1) }),
    /pending checkout/,
  )
  pay(s, o, 100)
  fulfill(o, 100)
  p.units[1].price = 280
  p.units[1].days = 60
  assert.equal(due(s, c).date, 100 + 90 * day)
  assert.equal(o.unitPrice, 250)
  const repeat = await reply(s, c, 'reorder')
  assert.deepEqual(repeat.cart, { p: 0, q: 2, price: 280, unitId: o.unitId })
  const data = JSON.parse(context(s, c, 'prices').input)
  assert.equal(data.purchases[0].unit, 'Box')
  assert.equal(data.catalog[1].priceIDR, 280)
  assert.match(data.approved[data.catalog[1].productIndex], /No sugar/)
  assert(!data.approved[0].includes('<'))
})
test('rejects duplicate units, markup attributes and non-image uploads', () => {
  const s = seed(false)
  assert.throws(
    () =>
      saveProduct(s, {
        ...product,
        units: [product.units[0], product.units[0]],
      }),
    /unique/,
  )
  assert.throws(
    () =>
      saveProduct(s, { ...product, rich: '<b onclick="bad()">Invalid</b>' }),
    /formatting/,
  )
  assert.throws(
    () =>
      saveProduct(s, {
        ...product,
        units: [{ ...product.units[0], image: 'data:text/html;base64,abcd' }],
      }),
    /image/,
  )
  assert.equal(s.products.length, 0)
})
test('stores generic quantities and stable product identities', () => {
  const s = seed(false)
  const p = saveProduct(s, {
    ...product,
    units: [{ ...product.units[0], base: 'ml', sachets: 250 }],
  })
  assert.equal(p.units[0].quantity, 250)
  assert.equal(
    saveProduct(s, { ...p, index: 0, units: [{ ...p.units[0], sachets: 250 }] })
      .id,
    p.id,
  )
})
