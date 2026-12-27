import { test } from 'node:test'
import assert from 'node:assert/strict'
import { importPages, updateFact, approvedText } from '../src/knowledge.mjs'
import { publish, defaults } from '../src/policy.mjs'
export function fixture() {
  const product = {
    id: 'a',
    name: 'Sample',
    info: 'Original',
    units: [{ id: 'u', label: 'Bag', price: 3000, stock: 3 }],
  }
  const s = {
    policyDraft: structuredClone(defaults),
    policy: structuredClone(defaults),
    products: [product],
  }
  const body = { productId: 'a', title: 'Source', pages: ['A fact'] }
  const { doc } = importPages(s, body)
  return { s, product, doc, body }
}
test('PDF sources are deduplicated, reviewed and isolated from product prices', () => {
  const { s, product, doc, body } = fixture()
  assert.equal(importPages(s, body).doc, doc)
  const b = {
    doc,
    productId: 'a',
    page: 1,
    type: 'Taste',
    value: 'Sweet',
    status: 'pending',
  }
  const save = (r) => updateFact(s, { ...b, ...r }, { name: 'Reviewer' })
  const { factId } = save({})
  assert.equal(approvedText({ policy: s.policyDraft }, product), 'Original')
  assert.throws(() => save({ page: 2 }))
  assert.throws(() => save({ status: 'approved', value: 'Rp45.000' }))
  save({ factId, revision: 1, status: 'approved' })
  assert.equal(approvedText(s, product), 'Original')
  publish(s)
  assert.match(approvedText(s, product), /Sweet/)
  assert.equal(product.units[0].price, 3000)
  assert.equal(s.factHistory.length, 2)
  assert.throws(() => save({ factId, revision: 1 }))
})

import { saveBrand, curatedReply } from '../src/knowledge.mjs'
import { decision, changeRule } from '../src/policy.mjs'
import { resolveCatalog } from '../src/core.mjs'
test('brand rules and source-backed FAQ stay scoped to the selected product', () => {
  const { s, product, doc } = fixture()
  s.products.push({ ...product, id: 'b', name: 'Other' })
  saveBrand(s, {
    name: 'Example',
    voice: 'Friendly',
    sales: 'Simple',
    members: ['a'],
  })
  const brand = s.policyDraft.brands[0]
  changeRule(s, {
    scope: 'brand/' + brand.id,
    intent: 'Budget',
    phrases: 'expensive',
    effect: 'budget',
  })
  const b = {
    doc,
    productId: 'a',
    page: 1,
    type: 'Testimonial',
    value: 'Praktis dibawa.',
    triggers: 'ulasan',
    status: 'approved',
  }
  const save = (x) => updateFact(s, { ...b, ...x }, { name: 'Reviewer' })
  assert.throws(() => save({}))
  assert.throws(() => save({ permission: 'on', value: 'Pasti sembuh' }))
  save({ permission: 'on' })
  save({ type: 'FAQ', triggers: 'taste', value: 'Manis.' })
  save({ type: 'Alias', value: 'Sample Name' })
  publish(s)
  const match = resolveCatalog(s, {}, 'Sample Name')
  assert.equal(match.product, product)
  assert.match(curatedReply(s, match, 'ulasan').text, /berbeda/)
  assert.equal(curatedReply(s, match, 'taste').text, 'Manis.')
  assert.equal(
    curatedReply(s, resolveCatalog(s, {}, 'Other'), 'taste'),
    undefined,
  )
  assert.equal(decision(s, {}, 'Sample expensive').strategy, 'budget')
  assert.equal(decision(s, {}, 'Other expensive').strategy, undefined)
})
