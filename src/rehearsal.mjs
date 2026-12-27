import {
  day,
  order,
  customer,
  reply,
  preview,
  reminderBatch,
  reminderText,
  simulateShipment,
} from './core.mjs'
import { reserve, expire, reconcile } from './payments.mjs'
import { startPilot } from './pilot.mjs'
import { analytics } from './analytics.mjs'
import { randomUUID } from 'node:crypto'

const start = Date.UTC(2026, 0, 1, 3)
const labels = {
  quote: 'Request a quote',
  confirm: 'Confirm checkout',
  pay: 'Pay first orders',
  fail: 'Simulate failed delivery',
  retry: 'Retry delivery',
  deliver: 'Confirm delivery',
  release: 'Release to Autopilot',
  snooze: 'Snooze for 7 days',
  repeat: 'Confirm reorder',
  second: 'Pay repeat order',
  replay: 'Replay payment',
  refund: 'Refund repeat order',
}
function create(kind) {
  const s = {
    kind,
    demo: true,
    now: start,
    customers: [],
    orders: [],
    enabled: [false, true, false, false, false],
    products: [
      {
        name: 'Sample',
        units: [
          { id: 'box', label: 'Box', days: 30, price: 120000, stock: 20 },
        ],
      },
    ],
    events: [],
    actions: [],
    step: 'quote',
  }
  if (kind === 'pilot') startPilot(s, { windowDays: 60, treatment: 50 }, start)
  for (const name of ['Ayu', 'Bima', 'Citra', 'Dani'].slice(
    0,
    s.pilot ? 4 : 1,
  )) {
    const c = customer(s, name, 'demo-' + name)
    Object.assign(c, { id: name, consent: true, mode: 'Autopilot' })
  }
  return s
}
function log(s, text) {
  s.events.push({ at: s.now, text })
}
function checkout(s, c, cart) {
  const o = order(s, c, cart.p, cart.q, cart.unitId)
  o.id = 'demo-' + s.orders.length
  o.at = s.now
  o.url = 'simulation:' + o.id
  reserve(s, o)
  delete c.cart
  log(s, c.name + ' · checkout ' + o.id + ' reserved for 48 hours')
}
function nextTime(s) {
  const times = []
  for (const o of s.orders) {
    if (!o.paid && !o.cancelled) times.push(o.expiresAt)
    if (o.fulfilled) times.push(o.fulfilled + 22 * day, o.fulfilled + 23 * day)
    if (o.paid) times.push(o.paid + 60 * day)
  }
  for (const c of s.customers) if (c.pause) times.push(c.pause)
  if (s.locked) times.push(s.locked + 600000, s.locked + 1800000)
  return Math.min(...times.filter((t) => t > s.now))
}
function tick(s, end) {
  const lead = s.customers[0]
  do {
    s.now = Math.min(end, nextTime(s))
    expire(s, s.now)
    if (s.orders[0]?.cancelled && ['pay', 'second'].includes(s.step)) {
      log(s, 'Checkout expired · stock released')
      s.step = s.step === 'pay' ? 'quote' : 'repeat'
    }
    if (s.locked && [600000, 1800000].includes(s.now - s.locked))
      log(
        s,
        s.now - s.locked === 600000
          ? 'Staff reminder · human lock active'
          : 'Supervisor alert · explicit release required',
      )
    for (const c of s.customers) {
      for (const x of preview(s, c, s.now).filter(
        (x) => x.at <= s.now && x.reason,
      )) {
        if (c.hold !== x.reason)
          (s.suppressions ??= []).push({
            reason: x.reason,
            customer: c.id,
            at: s.now,
          })
        if (c.hold !== x.reason) log(s, c.name + ' · held · ' + x.reason)
        c.hold = x.reason
      }
      const batch = reminderBatch(s, c, s.now)
      if (!batch.length) continue
      const text = reminderText(s, batch)
      for (const { o, kind } of batch) o.sent.push(kind)
      c.chat.push({
        at: s.now,
        reminder: true,
        products: batch.map((x) => x.o.p),
        status: 'Simulated',
        text,
      })
      log(s, c.name + ' · ' + text)
      if (c === lead && s.step === 'wait') s.step = 'repeat'
    }
  } while (s.now < end)
}
async function apply(s, cmd, days) {
  const lead = s.customers[0]
  if (cmd === 'advance' || cmd === 'next') {
    if (cmd === 'advance' && (!Number.isInteger(days) || days < 1 || days > 90))
      throw Error('Choose 1–90 days')
    const end = cmd === 'advance' ? s.now + days * day : nextTime(s)
    if (!Number.isFinite(end)) throw Error('No pending timed event')
    tick(s, end)
    return
  }
  if (cmd === 'snooze' && s.step === 'wait') {
    lead.pause = s.now + 7 * day
    log(s, lead.name + ' · LATER · reminders paused for 7 days')
    return
  }
  if (!Object.hasOwn(labels, cmd) || cmd !== s.step)
    throw Error('Refresh the rehearsal')
  if (cmd === 'second') s.now++
  log(s, labels[cmd])
  if (cmd === 'quote' || cmd === 'repeat') {
    for (const c of cmd === 'quote' ? s.customers : [lead]) {
      const text = cmd === 'quote' ? 'BUY Sample Box' : 'REORDER'
      const response = await reply(s, c, text)
      c.cart = response.cart
      log(s, c.name + ' · ' + text + ' → ' + response.text)
      if (cmd === 'repeat') await confirm(s, c)
    }
    s.step = cmd === 'quote' ? 'confirm' : 'second'
  } else if (cmd === 'confirm') {
    for (const c of s.customers) await confirm(s, c)
    s.step = 'pay'
  } else if (['pay', 'second', 'replay', 'refund'].includes(cmd)) {
    for (const o of cmd === 'pay'
      ? s.orders.filter((x) => !x.cancelled)
      : [s.orders[0]]) {
      const refund = cmd === 'refund'
      reconcile(
        s,
        o,
        {
          status: refund ? 'refund' : 'paid',
          total: o.total,
          amount: o.total,
          currency: 'IDR',
          reference: o.id + (refund ? '-refund' : '-paid'),
        },
        'Gateway',
        s.now,
        () => (['Ayu', 'Bima'].includes(o.customer) ? 0.1 : 0.9),
      )
    }
    s.step =
      cmd === 'pay'
        ? s.kind === 'retry'
          ? 'fail'
          : 'deliver'
        : cmd === 'second'
          ? 'replay'
          : cmd === 'replay'
            ? 'refund'
            : 'done'
  } else if (cmd === 'release') {
    lead.mode = 'Autopilot'
    delete s.locked
    s.step = 'wait'
  } else {
    for (const o of s.orders.filter((x) => x.paid)) {
      const path =
        cmd === 'retry'
          ? ['Retry', 'Shipped', 'Delivered']
          : ['Packed', 'Shipped', cmd === 'fail' ? 'Failed' : 'Delivered']
      for (const status of path)
        simulateShipment(s, o, status, o.shipment?.events.length ?? 0, s.now)
      log(s, o.customer + ' · ' + path.join(' → '))
    }
    if (cmd === 'fail') {
      lead.mode = 'Human'
      s.locked = s.now
    }
    s.step = cmd === 'fail' ? 'retry' : cmd === 'retry' ? 'release' : 'wait'
  }
}
async function confirm(s, c) {
  const result = await reply(s, c, 'CONFIRM')
  if (!result.checkout) throw Error('Checkout requires a new quote')
  checkout(s, c, result)
}
export async function rehearse(store, user, b) {
  if (!store.demo) throw Error('Demo only')
  const { kind, cmd, days } = b
  if (!['sale', 'retry', 'pilot'].includes(kind))
    throw Error('Invalid rehearsal')
  const key = user.id + '-' + kind
  const runs = (store.rehearsals ??= {})
  const old = runs[key]
  if (cmd !== 'view' && old?.version !== b.version)
    throw Error('Refresh the rehearsal')
  if (cmd === 'reset' && b.confirmed !== true) throw Error('Confirm reset')
  const s =
    !old || ['reset', 'reproduce'].includes(cmd)
      ? create(kind)
      : structuredClone(old)
  if (cmd !== 'view') {
    const actions =
      cmd === 'reset' ? [] : cmd === 'reproduce' ? old.actions : [{ cmd, days }]
    if (actions.length + s.actions.length > 150)
      throw Error('Reset before continuing')
    for (const a of actions) {
      await apply(s, a.cmd, a.days)
      s.actions.push(a)
    }
  }
  if (!old || cmd !== 'view') {
    s.version = randomUUID()
    runs[key] = s
  }
  const next = nextTime(s)
  return {
    ...s,
    next: Number.isFinite(next) ? next : null,
    label: labels[s.step],
    report: analytics(s, 90, s.now),
  }
}
