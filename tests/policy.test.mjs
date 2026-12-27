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

import { snapshot, publish, publishProductRules } from '../src/policy.mjs'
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

import { seedIndonesianDraft } from '../src/policy.mjs'
test('Indonesian examples affect only an untouched draft and never replace edits', async () => {
  const s = {
    policy: structuredClone(defaults),
    policyDraft: structuredClone(defaults),
    products: [],
  }
  seedIndonesianDraft(s)
  assert.deepEqual(s.policy, defaults)
  const preview = { ...s, policy: s.policyDraft }
  assert.ok((await reply(preview, {}, 'Paket hilang')).human)
  assert.equal(decision(preview, {}, 'Manfaatnya apa?').textOnly, true)
  assert.match(
    decision(preview, {}, 'Ada harga grosir?').reason,
    /Tim penjualan/,
  )
  s.policyDraft.instructions.voice = 'edited'
  assert.throws(() => seedIndonesianDraft(s))
  assert.equal(s.policyDraft.instructions.voice, 'edited')
})

import { saveProductGuards, deliveryLimits } from '../src/policy.mjs'
test('product guardrails and playbooks follow product identity, drafts and rollback', async () => {
  const s = seed(false)
  s.products = [
    {
      id: 'a',
      name: 'Sample A',
      aliases: 'Alpha',
      units: [{ id: 'x', label: 'Box', price: 500, stock: 2 }],
    },
    {
      id: 'b',
      name: 'Sample B',
      units: [{ id: 'y', label: 'Tin', price: 600, stock: 2 }],
    },
  ]
  s.policy = structuredClone(defaults)
  s.policy.guards.topics = 'common issue'
  s.policyDraft = structuredClone(s.policy)
  snapshot(s)
  const c = { lastProduct: 0, chat: [] }
  const data = {
    productId: 'a',
    topics: 'fragile',
    examples: 'damaged lid',
    review: 'no',
    reason: 'Local hold',
    media: '1',
    cooldown: '1',
    delay: '900',
  }
  saveProductGuards(s, data)
  changeRule(s, {
    scope: 'a',
    intent: 'Local rule',
    effect: 'text only',
    phrases: 'quote',
  })
  assert.ok(!(await reply(s, c, 'fragile')).sensitive)
  publish(s)
  assert.equal((await reply(s, c, 'fragile')).reason, 'Local hold')
  assert.equal((await reply(s, {}, 'Alpha fragile')).reason, 'Local hold')
  assert.ok(!(await reply(s, c, 'Sample B fragile')).sensitive)
  assert.ok((await reply(s, c, 'Sample B common issue')).sensitive)
  assert.equal(decision(s, c, 'quote').textOnly, true)
  assert.equal(decision(s, c, 'Sample B quote').textOnly, false)
  assert.deepEqual(deliveryLimits(s, s.products[0]), {
    ...s.policy.guards,
    media: 1,
    delay: 900,
  })
  assert.equal(deliveryLimits(s, s.products[1]), s.policy.guards)
  assert.throws(() => saveProductGuards(s, { ...data, productId: 'missing' }))
  saveProductGuards(s, { productId: 'a', remove: 'on' })
  assert.ok((await reply(s, c, 'fragile')).sensitive)
  publish(s, 1)
  assert.ok(!(await reply(s, c, 'fragile')).sensitive)
})

test('publishing one product preserves all other live settings and saved drafts', () => {
  const policy = {
    rules: [
      { scope: 'a', id: 'old' },
      { scope: 'b', id: 'other' },
    ],
    escalations: [{ scope: 'global', id: 'shared' }],
    productGuards: { a: { media: 1 }, b: { media: 2 } },
    instructions: { voice: 'live' },
    facts: [],
  }
  const draft = structuredClone(policy)
  draft.rules = [{ scope: 'a', id: 'new' }]
  draft.escalations.push(
    { scope: 'a', id: 'urgent' },
    { scope: 'b', id: 'later' },
  )
  delete draft.productGuards.a
  draft.productGuards.b.media = 3
  draft.instructions.voice = 'pending'
  draft.facts.push({ productId: 'a' })
  const before = structuredClone(draft)
  const s = { policy, policyDraft: draft, products: [{ id: 'a' }, { id: 'b' }] }
  snapshot(s)
  assert.throws(() => publishProductRules(s, 'global'), /Product not found/)
  publishProductRules(s, 'a')
  assert.deepEqual(s.policyDraft, before)
  assert.deepEqual(
    s.policy.rules.filter((r) => r.scope === 'a'),
    [draft.rules[0]],
  )
  assert.deepEqual(
    s.policy.rules.filter((r) => r.scope !== 'a'),
    [policy.rules[1]],
  )
  assert.deepEqual(s.policy.escalations, draft.escalations.slice(0, 2))
  assert.deepEqual(s.policy.productGuards, { b: { media: 2 } })
  assert.deepEqual(s.policy.instructions, policy.instructions)
  assert.deepEqual(s.policy.facts, [])
  assert.deepEqual(s.versions[0].policy, policy)
  assert.deepEqual(s.versions[1].policy, s.policy)
  draft.rules[0].id = 'edited'
  assert.equal(s.policy.rules.find((r) => r.scope === 'a').id, 'new')
})

test('publishing products in reverse order clears the combined draft indicator', () => {
  const s = {
    products: [{ id: 'a' }, { id: 'b' }],
    policy: { rules: [] },
    policyDraft: {
      rules: [
        { scope: 'a', id: 'one' },
        { scope: 'b', id: 'two' },
      ],
      productGuards: { a: { media: 1 }, b: { media: 2 } },
    },
  }
  publishProductRules(s, 'b')
  assert.deepEqual(s.policy.rules, [s.policyDraft.rules[1]])
  publishProductRules(s, 'a')
  assert.equal(JSON.stringify(s.policy), JSON.stringify(s.policyDraft))
})
