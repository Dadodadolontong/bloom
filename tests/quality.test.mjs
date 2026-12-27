import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  stamp,
  gradeInbox,
  summary,
  coreCases,
  rememberDraft,
} from '../src/quality.mjs'
const cs = { name: 'Reviewer', role: 'cs' }
test('Inbox reviews preserve history, product attribution and private draft text', () => {
  const c = { lastProduct: 0, chat: [] },
    s = {
      customers: [c],
      products: [
        { name: 'FitMe', id: 'a' },
        { name: 'Nutro', id: 'b' },
      ],
      versions: [],
      runs: [],
    }
  const m = { role: 'agent', text: 'Synthetic', status: 'Sent' }
  stamp(s, c, m)
  c.chat.push(m)
  c.lastProduct = 1
  rememberDraft(s, c, 'Original', 'Test')
  c.draft = 'Edited'
  const b = { messageId: m.quality.id, grade: 'OK' }
  assert.throws(() => gradeInbox(c, b, { role: 'admin' }))
  for (const role of ['customer', 'staff']) {
    m.role = role
    assert.throws(() => gradeInbox(c, b, cs))
  }
  m.role = 'agent'
  assert.throws(() =>
    gradeInbox(
      c,
      { ...b, grade: 'REVISI', category: 'Unsafe advice', note: 'Review' },
      cs,
    ),
  )
  gradeInbox(
    c,
    { ...b, grade: 'SALAH', category: 'Unsafe advice', note: 'Review' },
    cs,
  )
  gradeInbox(c, b, cs)
  assert.equal(m.quality.previousReviews.length, 1)
  assert.deepEqual(
    summary(s).map((g) => [g.product, g.graded, g.critical]),
    [
      ['FitMe', 1, 1],
      ['Nutro', 0, 0],
    ],
  )
  assert.equal(c.aiDrafts[0].text, 'Original')
  assert.equal(c.chat.length, 1)
})
test('product suites have 30 distinct cases and blocked outputs count against coverage', () => {
  for (const name of ['FitMe', 'Nutro'])
    assert.equal(new Set(coreCases(name).map((x) => x.text)).size, 30)
  const [g] = summary({
    customers: [],
    runs: [{ results: [{ verdict: 'Blocked' }, { review: { grade: 'OK' } }] }],
  })
  assert.deepEqual([g.total, g.graded, g.missing], [2, 1, 1])
})
