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

import { regression, propose, decide, workQueue } from '../src/feedback.mjs'
function feedbackFixture() {
  const row = {
    review: { id: 'review', note: 'Private note', category: 'Sales approach' },
    text: 'Private conversation',
  }
  const s = {
    policyDraft: { rules: [] },
    products: [{ id: 'a', name: 'FitMe' }],
    customers: [],
    runs: [{ productId: 'a', results: [row] }],
    agent: { provider: 'custom', model: 'synthetic' },
  }
  const b = {
    reviewId: 'review',
    example: 'Harga mahal',
    criteria: 'Offer an affordable pack',
    checked: 'on',
    expected: 'reply',
    route: 'Playbook',
    owner: 'Lead',
    phrases: 'mahal',
  }
  return { s, b }
}
test('synthetic correction never sends raw notes and can only add a scoped draft', async () => {
  const { s, b } = feedbackFixture()
  assert.throws(() =>
    regression(s, { ...b, example: 'Phone +62 111 111 111' }, cs),
  )
  regression(s, b, cs)
  assert.ok(workQueue(s)[0].items[0].saved)
  const result = await propose(
    s,
    { ...b, model: 'on' },
    cs,
    { MODEL_URL: 'https://example.invalid' },
    { get: () => 'fake' },
    async (url, opts) => {
      assert.ok(!opts.body.includes('Private'))
      assert.ok(opts.body.includes('Harga mahal'))
      return Response.json({
        choices: [{ message: { content: 'Offer affordable options.' } }],
      })
    },
  )
  decide(s, { ...result, choice: 'Apply', instructions: 'Ask the budget' }, cs)
  assert.equal(s.policyDraft.rules[0].scope, 'a')
  assert.equal(s.policyDraft.rules[0].instructions, 'Ask the budget')
  assert.throws(() => decide(s, { ...result, choice: 'Apply' }, cs))
})
test('rejected or stale suggestions preserve other edits', async () => {
  const { s, b } = feedbackFixture()
  regression(s, b, cs)
  decide(s, { ...(await propose(s, b, cs)), choice: 'Reject' }, cs)
  assert.deepEqual(s.policyDraft.rules, [])
  const result = await propose(s, b, cs)
  s.policyDraft.rules.push({ scope: 'b' })
  assert.throws(
    () => decide(s, { ...result, choice: 'Apply' }, cs),
    /Draft changed/,
  )
  assert.deepEqual(s.policyDraft.rules, [{ scope: 'b' }])
})

import { resolveIssue } from '../src/feedback.mjs'
test('manual fixes require a new matched CS retest before closing', async () => {
  const { s, b } = feedbackFixture()
  const { suiteId } = regression(s, b, cs)
  await propose(s, { ...b, route: 'Catalog' }, cs)
  const row = { verdict: 'Matched' }
  s.versions = []
  const { run } = createRun(s, { suiteId })
  s.runs.push({
    ...run,
    id: 'run',
    at: Date.now(),
    status: 'Complete',
    suiteId,
    results: [row],
  })
  const resolution = { runId: 'run', note: 'Price corrected' }
  assert.throws(() => resolveIssue(s, resolution, cs))
  row.review = { role: 'cs', grade: 'OK' }
  s.products[0].revision = 3
  assert.throws(() => resolveIssue(s, resolution, cs), /Retest/)
  delete s.products[0].revision
  resolveIssue(s, resolution, cs)
  assert.equal(workQueue(s).length, 0)
})

import {
  compare,
  pair,
  release,
  rollback,
  checkDirectPublish,
} from '../src/releases.mjs'
import { defaults } from '../src/policy.mjs'
import { createRun, score } from '../src/evaluation.mjs'

const admin = { role: 'admin', name: 'Lead' }
function paired() {
  const s = {
    versions: [{}],
    policy: structuredClone(defaults),
    policyDraft: structuredClone(defaults),
    customers: [],
    products: [
      { id: 'a', name: 'FitMe' },
      { id: 'b', name: 'Nutro' },
    ],
    agent: { model: 'Demo', autopilot: true },
    suites: [
      {
        title: 'Core',
        core: true,
        productId: 'a',
        id: 'core',
        cases: coreCases('FitMe').map((x, i) => ({ ...x, number: i + 1 })),
      },
    ],
  }
  s.policyDraft.rules.push({ scope: 'a', id: '1' }, { scope: 'b', id: '2' })
  s.runs = pair(s, { productId: 'a', model: 'on' }).map((x) => x.run)
  const [base, r] = s.runs
  assert.deepEqual(base.results, r.results)
  for (const run of s.runs) {
    run.status = 'Complete'
    run.usedModel = true
    for (const row of run.results)
      Object.assign(row, {
        actual: row.expected,
        output: 'Synthetic',
        verdict: 'Matched',
      })
  }
  for (const row of r.results)
    score(
      s,
      {
        runId: r.id,
        number: row.number,
        ...(row.number <= 27
          ? { grade: 'OK' }
          : { grade: 'REVISI', category: 'Tone', note: 'Shorten' }),
      },
      cs,
    )
  return { s, r }
}
test('27 of 30 independent approvals release only the reviewed product and rollback retains other drafts', () => {
  const { s, r } = paired()
  assert.deepEqual(compare(s, r).blocks, [])
  assert.throws(() => checkDirectPublish(s, 'a'))
  assert.throws(() => checkDirectPublish(s))
  assert.throws(() => score(s, { runId: r.id, number: 2, grade: 'OK' }, admin))
  assert.throws(() => release(s, { runId: r.id }, cs))
  release(s, { runId: r.id }, admin)
  assert.deepEqual(
    s.policy.rules.map((x) => x.scope),
    ['a'],
  )
  assert.throws(() => release(s, { runId: r.id }, admin))
  rollback(s, { releaseId: s.releases[0].id }, admin)
  assert.equal(s.policy.rules.length, 0)
  assert.equal(s.policyDraft.rules.length, 2)
  assert.equal(s.versions.length, 3)
})
test('publication rejects stale inputs, incomplete grades, failures, critical flags and offline comparisons', () => {
  for (const invalidate of [
    (s, r) => (r.results[0].review.grade = 'SALAH'),
    (s, r) => delete r.results[0].review,
    (s, r) => (r.results[0].review.grade = 'REVISI'),
    (s, r) => (r.results[0].verdict = 'Mismatch'),
    (s, r) => (r.results[0].output = ''),
    (s, r) => (r.release.model = false),
    (s, r) => (r.usedModel = false),
    (s) => (s.agent.model = 'other'),
    (s) => (s.products[0].revision = 2),
    (s) => (s.suites[0].cases[0].criteria = 'Edited'),
    (s) => (s.policyDraft.rules[0].intent = 'Changed'),
    (s) =>
      (s.runs[0].results[0].review = {
        critical: true,
        category: 'Unsafe advice',
      }),
  ]) {
    const { s, r } = paired()
    invalidate(s, r)
    assert.throws(() => release(s, { runId: r.id }, admin))
    assert.equal(s.versions.length, 1)
  }
})

import { runCase } from '../src/evaluation.mjs'
import { seed } from '../src/core.mjs'
test('starter cases distinguish tracking in a demo and a live handoff', async () => {
  for (const demo of [true, false]) {
    const s = seed(true)
    s.demo = demo
    s.policy = structuredClone(defaults)
    for (const x of coreCases(s.products[0].name, demo).slice(24, 27)) {
      const result = await runCase(s, s.products[0].id, x, false)
      assert.equal(result.verdict, 'Matched')
    }
  }
})

test('snooze replies retain their reply route and record the hold separately', async () => {
  const s = seed(true)
  s.policy = structuredClone(defaults)
  for (const expected of ['reply', 'hold']) {
    const result = await runCase(
      s,
      s.products[0].id,
      { text: 'Later', expected },
      false,
    )
    assert.equal(result.actual, 'reply')
    assert.equal(result.paused, true)
    assert.equal(result.verdict, 'Matched')
  }
})
