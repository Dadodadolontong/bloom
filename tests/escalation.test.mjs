import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  schedule,
  serviceHours,
  evaluate,
  saveEscalation,
} from '../src/escalation.mjs'
import { defaults } from '../src/policy.mjs'
const hours = schedule({
  zone: 'Asia/Jakarta',
  days: [1, 2, 3, 4, 5, 6],
  start: '08:00',
  end: '19:00',
  holidays: '2026-12-25',
  open: 'Available',
  closed: 'Closed',
  urgent: 'Immediate review',
})
test('hours use local day, holidays and exclusive closing time', () => {
  for (const [iso, value] of [
    ['2026-12-25T04:00Z', 'closed'],
    ['2026-12-26T01:00Z', 'open'],
    ['2026-12-26T12:00Z', 'closed'],
    ['2026-12-27T04:00Z', 'closed'],
  ])
    assert.equal(serviceHours(hours, Date.parse(iso)), value)
})
test('highest priority wins after hours, including an existing sensitive match', async () => {
  const policy = { ...structuredClone(defaults), hours }
  const s = {
    products: [{ id: 'a', name: 'Demo', units: [] }],
    policy,
    policyDraft: policy,
  }
  saveEscalation(s, {
    scope: 'a',
    priority: 'urgent',
    reason: 'Urgent',
    phrases: 'urgent',
  })
  saveEscalation(s, {
    scope: 'global',
    priority: 'high',
    reason: 'Complaint',
    phrases: 'rusak',
  })
  const run = (t) => evaluate(s, {}, t, Date.parse('2026-12-26T14:00Z'))
  const r = await run('urgent rusak')
  assert.equal(r.priority, 'urgent')
  assert.equal(r.text, 'Immediate review')
  assert.equal((await run('rusak')).text, 'Closed')
  assert.ok((await run('obat dokter boleh stop?')).sensitive)
  assert.ok((await run('STOP')).stop)
})

test('BPOM registration uses only unambiguous approved knowledge after escalation checks', async () => {
  const policy = structuredClone(defaults)
  const product = {
    id: 'a',
    name: 'Sample',
    unified: true,
    info: 'Sample\nTerdaftar di BPOM TR123456789',
    units: [{ id: 'u', label: 'Box', price: 100, stock: 1 }],
  }
  const s = {
    products: [product],
    orders: [],
    policy,
    policyDraft: structuredClone(policy),
  }
  const run = (text) => evaluate(s, { lastProduct: 0, chat: [] }, text)
  for (const question of [
    'Ada sertifikat bpom nya?',
    'Apakah ada sertifikat bpom',
    'Nomor BPOM Sample berapa?',
  ]) {
    const answer = await run(question)
    assert.equal(answer.fixed, true)
    assert.match(answer.text, /Sample.*TR123456789/)
  }
  assert.ok((await run('BPOM aman untuk ibu hamil?')).human)
  assert.doesNotMatch(
    (await run('Kirim foto sertifikat BPOM')).text || '',
    /TR123456789/,
  )
  policy.escalations = [
    {
      scope: 'a',
      phrases: 'bpom',
      priority: 'high',
      reason: 'Verify document',
    },
  ]
  assert.equal((await run('BPOM?')).reason, 'Verify document')
  policy.escalations = []
  product.info += '\nBPOM TR987654321'
  assert.match((await run('BPOM?')).reason, /beberapa/)
  product.info = ''
  assert.match((await run('BPOM?')).reason, /tidak tercantum/)
})
