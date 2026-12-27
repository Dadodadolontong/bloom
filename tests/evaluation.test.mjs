import assert from 'node:assert/strict'
import { test } from 'node:test'
import { saveSuite, createRun, executeRun, score } from '../src/evaluation.mjs'
import { defaults } from '../src/policy.mjs'
test('simulations isolate synthetic histories, show blocked steps and preserve CS grades', async () => {
  const s = {
    agent: { language: 'Automatic' },
    products: [
      {
        name: 'Sample',
        id: 'a',
        info: 'Sample',
        units: [{ label: 'Box', price: 30000, stock: 4, id: 'u' }],
      },
    ],
    policy: defaults,
    policyDraft: structuredClone(defaults),
    versions: [{}],
    customers: [{ name: 'Private' }],
    orders: [{ id: 'private' }],
  }
  const scenarios = [
    { text: 'Harga Sample', expected: 'reply', unit: 'u', contains: '30.000' },
    { text: 'admin', expected: 'review' },
    { text: 'checkout provider', expected: 'hold', requires: 'gateway' },
    { text: 'harga', expected: 'urgent' },
  ].map((x) => ({ ...x, criteria: 'Inspect' }))
  const { suiteId } = saveSuite(s, {
    productId: 'a',
    title: 'Simulation',
    scenarios: JSON.stringify(scenarios),
  })
  const job = createRun(s, { suiteId, revision: 'draft' })
  s.runs = [job.run]
  assert.ok(!JSON.stringify(job.state).includes('Private'))
  assert.deepEqual(job.state.orders, [])
  await executeRun(job, false, {}, null, () => {})
  assert.deepEqual(
    job.run.results.map((x) => x.verdict),
    ['Matched', 'Matched', 'Blocked', 'Mismatch'],
  )
  assert.equal(job.run.status, 'Complete')
  const grade = (number) =>
    score(s, { runId: job.run.id, number, grade: 'OK' }, { name: 'Reviewer' })
  grade(1)
  assert.equal(job.run.results[0].review.by, 'Reviewer')
  assert.throws(() => grade(3))
  assert.equal(s.products[0].units[0].stock, 4)
})
test('model evaluation runs in isolation with an injected provider and no customer history', async () => {
  const s = {
    agent: {
      autopilot: true,
      model: 'sample',
      provider: 'custom',
      language: 'Bahasa Indonesia',
    },
    policyDraft: structuredClone(defaults),
    versions: [{}],
    products: [
      {
        name: 'Sample',
        info: 'Approved test facts',
        id: 'sample',
        units: [{ id: 'u', label: 'Pack', price: 100, stock: 3 }],
      },
    ],
    customers: [{ name: 'Private customer' }],
    orders: [],
  }
  const { suiteId } = saveSuite(s, {
    productId: 'sample',
    title: 'Isolated run',
    scenarios: JSON.stringify([
      { text: 'Manfaatnya apa?', expected: 'reply', criteria: 'Grounded' },
      { text: 'Tolong admin', expected: 'review', criteria: 'Handoff' },
    ]),
  })
  const job = createRun(s, { suiteId, revision: 'draft', model: 'on' })
  let calls = 0
  await executeRun(
    job,
    true,
    { MODEL_URL: 'https://example.invalid' },
    { get: () => 'synthetic' },
    () => {},
    async (url, options) => {
      calls++
      assert.equal(url, 'https://example.invalid')
      assert.ok(!options.body.includes('Private customer'))
      assert.ok(options.body.includes('Approved test facts'))
      return Response.json({
        choices: [
          {
            message: {
              content: calls === 1 ? 'Berikut informasi produk contoh.' : 'OK',
            },
          },
        ],
      })
    },
  )
  assert.equal(calls, 2)
  assert.deepEqual(
    job.run.results.map((x) => x.verdict),
    ['Matched', 'Matched'],
  )
  assert.equal(job.run.results[0].photos, 0)
})
