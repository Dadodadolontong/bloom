import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  configure,
  context,
  draft,
  selectScript,
  keyStore,
  packLookup,
  options,
} from '../src/agent.mjs'
import { seed } from '../src/core.mjs'
const env = {
  ADMIN_PASSWORD: 'sample',
  MODEL_URL: 'https://example.invalid/chat',
  MODEL_KEY: 'test',
}
const store = () => keyStore(new DatabaseSync(':memory:'), 'sample')
for (const provider of [
  'openai',
  'claude',
  'openrouter',
  'huggingface',
  'custom',
]) {
  test(
    provider + ' sends a grounded request and parses the provider reply',
    async () => {
      const s = seed(true),
        c = s.customers[0],
        keys = store()
      s.agent = configure(
        {
          provider,
          model: 'sample-model',
          token: provider === 'custom' ? '' : 'test',
          language: 'Bahasa Indonesia',
        },
        env,
        keys,
      )
      assert(!JSON.stringify(s.agent).includes('test'))
      const result = await draft(
        s,
        c,
        'Ini berapa harganya?',
        env,
        keys,
        async (url, init) => {
          const body = JSON.parse(init.body)
          assert.equal(body.model, 'sample-model')
          if (provider === 'openrouter') assert.equal(body.max_tokens, 1500)
          assert(init.body.includes('Vitamin C'))
          assert(init.body.includes('Bahasa Indonesia'))
          assert(!init.body.includes(c.name))
          assert.equal(
            init.headers['x-api-key'] || init.headers.Authorization,
            provider === 'claude' ? 'test' : 'Bearer test',
          )
          const msg = {
            text: 'Halo Kak',
            type: provider === 'claude' ? 'text' : 'output_text',
          }
          return Response.json(
            provider === 'openai'
              ? { output: [{ content: [msg] }] }
              : provider === 'claude'
                ? { content: [msg] }
                : { choices: [{ message: { content: msg.text } }] },
          )
        },
      )
      assert.equal(result.text, 'Halo Kak')
    },
  )
}
test('manual subscription uses no network and masks identifiers', async () => {
  const s = seed(true),
    keys = store()
  s.agent = configure({ provider: 'subscription' }, env, keys)
  const c = s.customers[0]
  const r = await draft(
    s,
    c,
    'halo user@example.org +628123456789 https://example.org',
    env,
    keys,
    () => assert.fail(),
  )
  assert(r.prompt.includes('[private]'))
  assert(!/example.org|628123/.test(r.prompt))
  assert(JSON.parse(context(s, c, 'Hi').input).purchases.length)
})
test('Autopilot inserts catalog prices and refuses arbitrary routing responses', async () => {
  const s = seed(true),
    keys = store(),
    c = s.customers[0]
  s.agent = configure(
    { provider: 'custom', model: 'test', autopilot: 'on' },
    env,
    keys,
  )
  const choose = (answer) =>
    selectScript(s, c, 'harga?', env, keys, async (_, init) =>
      Response.json({
        choices: [
          {
            message: {
              content: init.body.includes('Classify the latest')
                ? answer
                : init.body.includes('Review a draft')
                  ? 'OK'
                  : 'Ini harganya, Kak.',
            },
          },
        ],
      }),
    )
  assert.match((await choose('PRICE:0')).text, /Rp150.000/)
  assert((await choose('PRICE:999')).human)
  assert((await choose('Give 90% off')).human)
  assert(
    (await draft(s, c, 'aman untuk ibu hamil?', env, keys, () => assert.fail()))
      .human,
  )
  await assert.rejects(
    draft(
      s,
      c,
      'hello',
      env,
      keys,
      async () => new Response('', { status: 429 }),
    ),
    /429/,
  )
})
test('full facts, pack matching, real price, image selection and fact review', async () => {
  const s = seed(true),
    c = s.customers[0],
    keys = store()
  s.agent = configure(
    { provider: 'custom', model: 'test', autopilot: 'on' },
    env,
    keys,
  )
  const p = s.products[0]
  p.info = 'Approved facts. '.repeat(90) + 'Contains oats.'
  p.units = [
    {
      id: 'large',
      label: 'Box @40 sachet',
      price: 177000,
      stock: 1,
      image: 'large-photo',
    },
    {
      id: 'small',
      label: 'Pocket @3 sachet',
      price: 19000,
      stock: 1,
      image: 'small-photo',
    },
  ]
  const run = async (message, route, caption, review = 'OK') => {
    const responses = [route, caption, review]
    return selectScript(s, c, message, env, keys, async (_, init) => {
      const body = JSON.parse(init.body)
      if (responses.length === 2)
        assert.equal(JSON.parse(body.messages[1].content).approved, p.info)
      assert(!init.body.includes('small-photo'))
      return Response.json({
        choices: [{ message: { content: responses.shift() } }],
      })
    })
  }
  const r = await run(
    'Harga Vitamin C 3 sachet?',
    'INFO:0',
    'Yang ini kemasan kecilnya, Kak.',
  )
  assert.equal(r.image, 'small-photo')
  assert.match(r.text, /Rp19.000/)
  assert(!r.text.includes('177.000'))
  const inline = await run(
    'harga 3 sachet?',
    'PRICE:1',
    'Pocket @3 sachet harganya {{PRICE}}, Kak.',
  )
  assert.equal(inline.text, 'Pocket @3 sachet harganya Rp19.000, Kak.')
  const general = await run(
    'Ceritakan tentang Vitamin C?',
    'GENERAL:0',
    'Ada dua ukuran, Kak.',
  )
  assert.deepEqual(
    general.messages.slice(0, 2).map((m) => m.image),
    ['small-photo', 'large-photo'],
  )
  assert.match(general.text, /Rp177.000/)
  assert.match((await run('harga?', 'INFO:0', 'Rp1')).reason, /filter harga/i)
  assert.match((await run('info?', 'INFO:0', 'TR123456789')).reason, /5 digit/)
  assert.match(
    (await run('info?', 'INFO:0', 'HANDOFF')).reason,
    /Draf jawaban produk: .*HANDOFF/,
  )
  assert.match(
    (await run('info?', 'INFO:0', 'Detail', 'HANDOFF')).reason,
    /Verifikasi jawaban produk: .*HANDOFF/,
  )
  assert.match(
    (await run('info?', 'INFO:0', 'HANDOFF:MISSING_FACT')).reason,
    /tidak ditemukan oleh model/,
  )
  assert.match(
    (await run('info?', 'INFO:0', 'Detail', 'HANDOFF:UNSUPPORTED')).reason,
    /Klaim tidak didukung/,
  )
  assert((await run('harga?', 'INFO:0', 'Invented claim', 'HANDOFF')).human)
  assert((await run('info?', 'INFO:0', 'Approved facts. '.repeat(8))).human)
  p.units[1].stock = 0
  assert((await run('3 sachet?', 'PRICE:0', 'This one.')).human)
})
test('shared pack names compare only matching units and generic requests show all options', () => {
  const s = seed(false)
  s.agent = { language: 'Bahasa Indonesia' }
  s.products.push({
    name: 'Sample',
    units: [
      'Pocket @3 sachet',
      'Value pack @10 sachet',
      'Showbox @30 sachet',
      'Value pack @40 sachet',
    ].map((label, i) => ({
      label,
      price: [19000, 59000, 175000, 177000][i],
      stock: 5,
      image: 'photo-' + i,
    })),
  })
  const ask = (t) => packLookup(s, {}, t)
  const both = ask('Yang value pack seperti apa?')
  assert.deepEqual(
    both.messages.map((m) => m.image),
    ['photo-1', 'photo-3', undefined],
  )
  assert.match(both.messages[2].text, /Rp4.425\/sachet/)
  assert.match(both.messages[2].text, /Rp1.475 per sachet/)
  for (const q of [
    'Apa opsi apa saja?',
    'Sample ada kemasan apa aja?',
    'Harga Sample?',
    'Minta foto semua pilihan',
  ]) {
    const all = ask(q)
    assert.deepEqual(
      all.messages.map((m) => m.image),
      ['photo-0', 'photo-1', 'photo-2', 'photo-3', undefined],
    )
    for (const [i, rate] of ['6.333', '5.900', '5.833', '4.425'].entries())
      assert(all.messages[i].text.includes('Rp' + rate + '/sachet'))
    assert.match(all.messages[4].text, /Rp2.000 dapat 10 sachet/)
  }
  assert.deepEqual(ask('Halo kak, yang value pack modelnya bagaimana?'), both)
  assert.equal(ask('Yang isi 10').image, 'photo-1')
  assert.match(both.text, /Rp59.000/)
  assert.match(both.text, /Rp177.000/)
  assert(!both.image)
  for (const [i, n] of [3, 10, 30, 40].entries()) {
    const result = ask('Berapa harga Sample isi ' + n + ' sachet?')
    assert.equal(result.image, 'photo-' + i)
    assert(
      result.text.includes(
        'Rp' + s.products[0].units[i].price.toLocaleString('id-ID'),
      ),
    )
  }
  assert(!ask('Apakah 3 sachet aman?'))
  s.products[0].units[3].stock = 0
  const reduced = ask('Harga Sample?')
  assert.equal(reduced.messages.length, 4)
  assert.match(reduced.messages.at(-1).text, /Showbox/)
  assert(!reduced.text.includes('40 sachet'))
})
test('encrypted credentials stay outside public provider metadata and can be removed', () => {
  const keys = store()
  keys.put('openai', 'test-key')
  assert.equal(keys.get('openai'), 'test-key')
  assert(!JSON.stringify(options(env, keys)).includes('test-key'))
  keys.remove('openai')
  assert(!keys.has('openai'))
})

test('general benefits follow the active product and still require claim review', async () => {
  const s = seed(true),
    keys = store()
  s.agent = configure(
    { provider: 'custom', model: 'test', autopilot: 'on' },
    env,
    keys,
  )
  const c = { chat: [] }
  const ask = async (review = 'OK') => {
    let calls = 0
    const a = await selectScript(
      s,
      c,
      'Manfaatnya apa?',
      env,
      keys,
      async (_, init) => {
        const brief = JSON.parse(JSON.parse(init.body).messages[1].content)
        assert.equal(brief.product, s.products[c.lastProduct].name)
        assert.equal(brief.approved, s.products[c.lastProduct].info)
        return Response.json({
          choices: [
            {
              message: {
                content: ++calls === 1 ? 'Ini untuk rutinitas harian.' : review,
              },
            },
          ],
        })
      },
    )
    assert.equal(calls, c.lastProduct === undefined ? 0 : 2)
    return a
  }
  assert.match((await ask()).text, /mana/)
  for (const i of [0, 1, 0]) {
    c.lastProduct = i
    const answer = await ask()
    assert.equal(answer.productIndex, i)
    assert.equal(answer.image, undefined)
    assert.equal(answer.text, 'Ini untuk rutinitas harian.')
  }
  assert.ok((await ask('HANDOFF')).human)
})

import {
  decision,
  changeRule,
  defaults,
  seedIndonesianDraft,
} from '../src/policy.mjs'
test('AI guidance uses available units, handles budget and keeps review checks', async () => {
  const s = seed(false),
    keys = store()
  s.agent = configure(
    { provider: 'custom', model: 'test', autopilot: 'on' },
    env,
    keys,
  )
  const p = {
    id: 'a',
    name: 'Herbal sample',
    info: 'Herbal tea',
    units: [
      { id: 'a', label: 'Box', stock: 1, price: 40000 },
      { id: 'b', label: 'Tin', stock: 0, price: 10000 },
    ],
  }
  s.products = [p]
  s.policyDraft = structuredClone(defaults)
  seedIndonesianDraft(s)
  s.policy = s.policyDraft
  const c = { chat: [], lastProduct: 0 }
  const ask = async (text, caption, review = 'OK') => {
    const d = decision(s, c, text)
    let n = 0
    return selectScript(
      { ...s, decision: d },
      c,
      text,
      env,
      keys,
      async (_, init) => {
        const brief = JSON.parse(JSON.parse(init.body).messages[1].content)
        assert.equal(
          brief.availableUnits.length,
          p.units.filter((u) => u.stock).length,
        )
        return Response.json({
          choices: [{ message: { content: n++ ? review : caption } }],
        })
      },
    )
  }
  assert.match(
    (await ask('Bingung pilih kemasan', 'Saat ini hanya ada satu ukuran.'))
      .text,
    /Box.*Rp40.000/,
  )
  assert.ok((await ask('Kemahalan', 'Mau ukuran lain?')).human)
  p.units[1].stock = 1
  assert.match(
    (await ask('Kemahalan', 'Ini yang paling ringan di kantong.')).text,
    /Tin.*Rp10.000/,
  )
  assert.equal(
    (await ask('Bingung pilih kemasan tanpa foto', 'Berapa anggarannya?')).text,
    'Berapa anggarannya?',
  )
  assert.ok((await ask('Kemahalan', 'Harga khusus', 'HANDOFF')).human)
  changeRule(s, {
    scope: 'global',
    phrases: 'pilihan',
    effect: 'guide',
    availability: 'multiple',
    intent: 'Bantu',
  })
  assert.equal(decision(s, c, 'pilihan').strategy, 'guide')
  p.units[1].stock = 0
  assert.equal(decision(s, c, 'pilihan').strategy, undefined)
})
