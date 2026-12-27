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

import { packLookup } from '../src/agent.mjs'
import { migrateUnits } from '../src/core.mjs'
test('catalog focus switches, filters families and respects verified quantities', async () => {
  const unit = (label, price, quantity, base, aliases = '', family = '') => ({
    id: label,
    label,
    price,
    quantity,
    base,
    stock: 5,
    image: label,
    aliases,
    family,
  })
  const s = seed(false)
  s.agent = { language: 'English' }
  s.products = [
    {
      name: 'Leaf',
      aliases: 'Tea',
      units: [
        unit('Mini', 100, 3, 'bag', 'tiny', 'box'),
        unit('Maxi', 200, 10, 'bag', '', 'box'),
      ],
    },
    {
      name: 'Nectar',
      aliases: 'Honey',
      units: [unit('Bottle', 300, null, '')],
    },
    {
      name: 'Mist',
      units: [unit('Travel', 400, 75, 'ml'), unit('Large', 500, 150, 'ml')],
    },
  ]
  migrateUnits(s)
  const c = { lastProduct: 0, chat: [] }
  const ask = (t) => packLookup(s, c, t)
  assert.equal(ask('Yang box?').messages.length, 3)
  assert.equal(ask('Tea tiny').image, 'Mini')
  assert.equal(ask('paling murah').image, 'Mini')
  assert.equal(ask('Kalau Honey?').image, 'Bottle')
  assert.equal(ask('Mist 150 ml').image, 'Large')
  assert.equal(ask('Mist 150 gram'), undefined)
  assert.ok((await reply(s, { ...c, lastProduct: 1 }, 'Berapa ml?')).human)
  assert.ok((await reply(s, c, 'Ada produk apa saja?')).fixed)
  assert.equal(ask('Manfaatnya apa?'), undefined)
})

import { snapshot, publish } from '../src/policy.mjs'
test('rollback appends independent versions and rejects missing scopes', () => {
  const s = {
    products: [],
    policy: structuredClone(defaults),
    policyDraft: structuredClone(defaults),
  }
  snapshot(s)
  s.policyDraft.instructions.voice = 'bright'
  publish(s)
  s.policyDraft.instructions.voice = 'new'
  assert.equal(s.policy.instructions.voice, 'bright')
  publish(s, 1)
  assert.deepEqual(s.policy, defaults)
  assert.equal(s.versions.length, 3)
  assert.equal(s.versions[1].policy.instructions.voice, 'bright')
  s.policyDraft.rules.push({ scope: 'unknown' })
  assert.throws(() => publish(s))
  assert.throws(() => publish(s, 33))
})
