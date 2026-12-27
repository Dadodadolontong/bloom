import { test } from 'node:test'
import assert from 'node:assert/strict'
import { receive, complete, escalate } from '../src/responses.mjs'
test('response clock retains first inbound and handoff across follow-ups and failed sends', () => {
  const c = {}
  receive(c, 1000)
  escalate(c, 'Handoff', 2000)
  receive(c, 3000)
  escalate(c, 'Message', 3000)
  complete(c, { role: 'agent', reminder: true }, 3500)
  complete(c, { role: 'staff', status: 'Unconfirmed' }, 4000)
  const m = { role: 'staff', status: 'Submitted' }
  complete(c, m, 5000)
  assert.deepEqual(m.response, {
    since: 1000,
    at: 5000,
    assigned: 2000,
    count: 2,
    elapsed: 4000,
    handling: 3000,
  })
  const next = { role: 'staff', status: 'Submitted' }
  complete(c, next, 6000)
  assert.equal(next.response, undefined)
  receive(c, 7000)
  const ai = { role: 'agent', status: 'Submitted' }
  complete(c, ai, 7200)
  assert.equal(ai.response.handling, 200)
})
