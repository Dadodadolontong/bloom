import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeBrief } from '../src/brief.mjs'
import { approvedText, curatedReply } from '../src/knowledge.mjs'
import { saveProduct } from '../src/catalog.mjs'
test('private draft, isolated preview, publish and restore stay scoped to one product', () => {
  const p = {
    name: 'Example',
    id: 'one',
    info: 'Original',
    units: [{ label: 'Box', stock: 5, days: 1, price: 100, id: 'box' }],
  }
  const s = {
    products: [p, { id: 'two', info: 'Other' }],
    customers: [],
    orders: [],
    policy: {
      facts: [
        {
          type: 'Description',
          productId: 'one',
          status: 'approved',
          value: 'Old',
        },
        {
          type: 'FAQ',
          productId: 'one',
          status: 'approved',
          triggers: 'question',
          value: 'Previous answer',
        },
      ],
    },
  }
  const changes = (action, sequence, extra = {}) =>
    changeBrief(
      s,
      {
        action,
        productId: p.id,
        sequence,
        revision: p.revision || 0,
        rich: '<b>New</b>',
        notes: 'Private',
        ...extra,
      },
      { name: 'Editor' },
    )
  assert.throws(() => changes('saveBrief', 0, { rich: '<script>' }))
  changes('saveBrief', 0)
  assert.throws(() => changes('publishBrief', 0))
  const preview = changes('previewBrief', 1)
  assert.equal(approvedText(preview, preview.products[0]), 'New')
  assert.equal(approvedText(s, p), 'Old')
  assert.equal(
    curatedReply(s, { product: p }, 'question').text,
    'Previous answer',
  )
  changes('publishBrief', 1)
  assert.equal(approvedText(s, p), 'New')
  assert.equal(curatedReply(s, { product: p }, 'question'), undefined)
  assert.equal(s.products[1].info, 'Other')
  assert.ok(!JSON.stringify(p).includes('Private'))
  changes('restoreBrief', 2, { version: 0 })
  assert.equal(s.briefs.one.draft.info, 'Original')
  assert.equal(p.info, 'New')
  const edited = saveProduct(s, { ...p, index: 0, rich: 'Overwrite' })
  assert.equal(approvedText(s, edited), 'New')
})
