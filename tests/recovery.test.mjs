import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  begin,
  status,
  staffReply,
  customerTurn,
  alertDue,
  finish,
  metrics,
  defaults as cfg,
  minute,
  settings,
} from '../src/recovery.mjs'
import { receive, escalate } from '../src/responses.mjs'
import { routing, evaluate, saveEscalation } from '../src/escalation.mjs'
const chat = (route = {}) => {
  const c = {
    id: 'example',
    mode: 'Human',
    chat: [{ role: 'customer', text: 'admin' }],
  }
  begin(c, 'Staff requested', route, 1)
  return c
}
function answer(c, text = 'Here is the requested information.') {
  c.chat.push({ role: 'staff', text })
  staffReply(c, cfg, minute)
}
function turn(c, text, result = {}) {
  c.chat.push({ role: 'customer', text })
  return customerTurn(c, cfg, {}, result, text, 1, true, 2 * minute)
}
test('waiting time starts at handoff and repeat messages cannot postpone alerts', () => {
  const c = chat()
  receive(c, 1)
  escalate(c, 'Handoff', minute)
  receive(c, 9 * minute)
  escalate(c, 'Message', 9 * minute)
  assert.equal(alertDue(c, cfg, 10 * minute), undefined)
  assert.equal(alertDue(c, cfg, 11 * minute), 'reminded')
  c.waiting.reminded = 11 * minute
  assert.equal(alertDue(c, cfg, 12 * minute), undefined)
  assert.equal(alertDue(c, cfg, 31 * minute), 'supervised')
  c.waiting.supervised = 31 * minute
  assert.equal(alertDue(c, cfg, 35 * minute), undefined)
  assert.equal(status(c, cfg, true, 1e9).due, undefined)
})
test('staff reply starts the idle window and clear acknowledgement shortens it', () => {
  const c = chat()
  answer(c)
  assert.equal(status(c, cfg, true, minute).due, 31 * minute)
  assert.equal(turn(c, 'Terima kasih, sudah jelas!'), 'closed')
  assert.equal(status(c, cfg, true, minute * 2).due, 7 * minute)
  c.recovery.extension = 30 * minute
  assert.equal(status(c, cfg, true).due, 37 * minute)
  assert.equal(turn(c, 'Mau pesan lagi'), undefined)
})
test('pending investigations, locks, manual review and pauses veto recovery', () => {
  for (const route of [
    { priority: 'urgent' },
    { recovery: 'Confirm' },
    { recovery: 'Lock' },
    {},
  ]) {
    const c = chat(route)
    answer(
      c,
      route.priority || route.recovery
        ? 'Here is the answer'
        : 'Sebentar ya Kak, saya cek dulu.',
    )
    assert.equal(turn(c, 'Terima kasih'), undefined)
    assert.equal(status(c, cfg, true).due, undefined)
  }
  const c = chat()
  answer(c)
  assert.equal(status(c, cfg, false).due, undefined)
  assert.equal(status(c, { ...cfg, enabled: false }, true).due, undefined)
  assert.equal(turn(c, 'Terima kasih, tapi belum sampai'), undefined)
})
test('a clear purchase intent may resume after resolution, never on a protected turn', () => {
  const c = chat()
  answer(c)
  assert.equal(turn(c, 'Kak mau pesan lagi'), undefined)
  c.recovery.resolved = true
  assert.equal(turn(c, 'Kak mau pesan lagi'), 'resume')
  assert.equal(
    turn(c, 'Berapa harga?', { human: true, protectedReview: true }),
    undefined,
  )
  assert.ok(c.recovery.sensitive)
})
test('product-specific recovery is published with the rule and cannot weaken medical protections', async () => {
  const s = {
    products: [
      { id: 'a', name: 'Example', units: [] },
      { id: 'b', name: 'Other', units: [] },
    ],
    orders: [],
    policyDraft: { rules: [] },
  }
  saveEscalation(s, {
    scope: 'a',
    priority: 'normal',
    reason: 'Review',
    phrases: 'dokter',
    recovery: 'Idle',
  })
  s.policy = s.policyDraft
  const c = chat()
  assert.equal(routing(s, c, 'Other dokter').recovery, undefined)
  const result = await evaluate(s, c, 'Example dokter')
  assert.equal(result.recovery, 'Idle')
  assert.equal(result.protectedReview, true)
  begin(c, result.reason, result)
  answer(c)
  assert.equal(status(c, cfg, true).due, undefined)
})
test('recovery is silent, records a staff note and counts sales and returns once', () => {
  const c = chat()
  answer(c)
  const n = c.chat.length
  finish(c, true, 'Resolved', minute * 31)
  assert.equal(c.chat.length, n)
  assert.equal(c.handoffs.at(-1).kind, 'Recovery')
  assert.equal(c.mode, 'Autopilot')
  c.mode = 'Human'
  begin(c, 'Next issue', {}, minute * 60)
  const o = { customer: c.id, at: minute * 40, paid: minute * 45 }
  const m = metrics({ customers: [c], orders: [o, o], recoverySettings: cfg })
  assert.deepEqual(
    [m.active, m.again, m.auto, m.sales, m.total],
    [1, 1, 1, 1, 1],
  )
})
test('settings reject invalid durations and inactive supervisors', () => {
  assert.throws(() => settings({ ...cfg, remind: 31 }, []))
  assert.throws(() =>
    settings({ ...cfg, supervisor: 'x' }, [
      { id: 'x', alerts: true, enabled: false },
    ]),
  )
  assert.equal(settings({ ...cfg, enabled: 'on' }, []).enabled, true)
})
