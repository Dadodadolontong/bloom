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
