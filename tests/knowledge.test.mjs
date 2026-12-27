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
