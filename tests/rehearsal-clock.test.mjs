import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rehearse } from '../src/rehearsal.mjs'
function driver(kind, store = { demo: true }) {
  let version
  return async (cmd, days) => {
    const r = await rehearse(
      store,
      { id: 'cs' },
      { cmd, kind, version, days, confirmed: cmd === 'reset' },
    )
    version = r.version
    return r
  }
}
test('same cohort drives reminders, maturity, deterministic replay and reversal', async () => {
  const store = { demo: true }
  const run = driver('pilot', store)
  for (const cmd of [
    'view',
    'quote',
    'confirm',
    'pay',
    'deliver',
    'next',
    'snooze',
    'next',
  ])
    await run(cmd)
  const due = await run('view')
  assert.deepEqual(
    due.customers.map((c) => c.chat.length),
    [0, 1, 0, 0],
  )
  const awake = await run('next')
  assert.deepEqual(
    awake.customers.map((c) => c.chat.length),
    [1, 1, 0, 0],
  )
  for (const cmd of ['repeat', 'second', 'replay']) await run(cmd)
  const mature = await run('advance', 32)
  assert.equal(mature.report.treatment.rate, 0.5)
  assert.equal(mature.report.treatment.perBuyer, 60000)
  assert.equal(mature.report.control.rate, 0)
  assert.equal(mature.report.funnel.attributed, 1)
  assert.equal(mature.report.funnel.reminded, 2)
  assert.equal(mature.report.funnel.delivered, 4)
  const replay = await run('reproduce')
  assert.deepEqual(replay.report, mature.report)
  assert.deepEqual(replay.events, mature.events)
  assert.equal(replay.products[0].units[0].stock, 15)
  const refund = await run('refund')
  assert.equal(refund.report.treatment.rate, 0)
  assert.equal(refund.report.funnel.repeat, 0)
  assert.equal(refund.report.treatment.perBuyer, 0)
  const other = driver('sale', store)
  await other('view')
  await other('quote')
  assert.equal((await run('reset')).orders.length, 0)
  assert.equal((await other('view')).step, 'confirm')
  assert.equal(store.orders, undefined)
})
test('staff lock survives clock jumps and expired checkout releases stock', async () => {
  const run = driver('retry')
  for (const cmd of ['view', 'quote', 'confirm']) await run(cmd)
  assert.equal((await run('next')).products[0].units[0].stock, 20)
  for (const cmd of [
    'quote',
    'confirm',
    'pay',
    'fail',
    'next',
    'next',
    'retry',
  ])
    await run(cmd)
  const held = await run('advance', 40)
  assert.equal(held.customers[0].mode, 'Human')
  assert.equal(held.customers[0].chat.length, 0)
  assert.equal((await run('release')).customers[0].mode, 'Autopilot')
  await assert.rejects(() => run('advance', 0))
  await assert.rejects(
    () =>
      rehearse({ demo: false }, { id: 'cs' }, { kind: 'sale', cmd: 'view' }),
    /Demo only/,
  )
})
