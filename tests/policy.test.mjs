import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, fields } from '../src/policy.mjs'
import { context } from '../src/agent.mjs'
import { seed } from '../src/core.mjs'
test('only published preferences enter model instructions', () => {
  const s = seed(false)
  s.agent = {}
  s.policy = structuredClone(defaults)
  const draft = fields(defaults.instructions, { voice: 'gentle guide' })
  const prompt = () => context(s, { chat: [] }, 'hi').instructions
  assert.ok(!prompt().includes('gentle guide'))
  s.policy.instructions = draft
  assert.match(prompt(), /gentle guide/)
  assert.throws(() => fields(defaults.instructions, { voice: '{{secret}}' }))
})

import { guards, mediaPlan } from '../src/policy.mjs'
import { reply } from '../src/core.mjs'
test('extra restrictions preserve stop and medical review', async () => {
  const g = guards({ ...defaults.guards, topics: 'wholesale', media: 1 })
  const s = { policy: { guards: g } }
  assert.ok((await reply(s, {}, 'Wholesale')).human)
  assert.ok((await reply(s, {}, 'stop wholesale')).stop)
  assert.ok((await reply(s, {}, 'hamil')).human)
  assert.throws(() => guards({ ...g, delay: 0 }))
  assert.deepEqual(
    mediaPlan(
      { messages: [1, 2, 3].map((image) => ({ image })) },
      { chat: [{ role: 'agent', image: 1, at: 20 }] },
      g,
      30,
    ).map((m) => m.image),
    [undefined, 2, undefined],
  )
})

import { decision, changeRule, applyRules } from '../src/policy.mjs'
test('product overrides cannot weaken global limits or conflicting actions', () => {
  const policy = { rules: [] },
    s = {
      policy,
      policyDraft: policy,
      products: [{ name: 'Tea', id: 'a', category: 'drink' }],
    }
  const rule = (scope, effect) =>
    changeRule(s, { intent: 'prices', phrases: 'quote', scope, effect })
  rule('global', 'text only')
  rule('a', 'respond')
  const d = () => decision(s, {}, 'Tea quote')
  assert.equal(applyRules({ image: 12 }, d()).image, undefined)
  rule('a', 'no comparison')
  assert.match(d().reason, /Conflicting/)
  rule('category/drink', 'review')
  assert.equal(d().reason, 'prices')
  assert.throws(() => rule('a', 'run'))
})
