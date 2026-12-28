import {
  checkDirectPublish,
  pair,
  compare as compareRelease,
  release,
  rollback,
} from './releases.mjs'
import {
  resolveIssue,
  workQueue,
  regression,
  propose,
  decide,
} from './feedback.mjs'
import { changeBrief } from './brief.mjs'
import * as recovery from './recovery.mjs'
import { assessResolution, staffSummary } from './agent.mjs'
import { correctAddress, resolveReturn } from './returns.mjs'
import { rehearse } from './rehearsal.mjs'
import {
  stamp,
  rememberDraft,
  gradeInbox,
  issues,
  summary,
  coreCases,
} from './quality.mjs'
import { benchmark } from './benchmark.mjs'
import { saveSuite, createRun, executeRun, score } from './evaluation.mjs'
import {
  explainReview,
  recordHandoff,
  evaluate,
  schedule,
  saveEscalation,
  rank,
  routing,
} from './escalation.mjs'
import {
  defaults as automationDefaults,
  settings,
  stages,
} from './automation.mjs'
import {
  simulateCheckout,
  reconcile,
  reserve,
  expire,
  closeCheckout,
} from './payments.mjs'
import { startPilot, closePilot } from './pilot.mjs'
import { backup, dailyBackup } from './backup.mjs'
import { saveBrand, factTypes, importPages, updateFact } from './knowledge.mjs'
import { teamStore } from './team.mjs'
import { receive, escalate, complete, queueFor } from './responses.mjs'
import {
  saveProductGuards,
  deliveryLimits,
  seedIndonesianDraft,
  snapshot,
  publish,
  publishProductRules,
  defaults,
  fields,
  guards,
  mediaPlan,
  changeRule,
  decision,
  applyRules,
} from './policy.mjs'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

import { saveProduct, legacyProduct } from './catalog.mjs'
import {
  configure,
  keyStore,
  options,
  draft,
  packLookup,
  selectScript,
  alternatives,
} from './agent.mjs'
import {
  seed,
  resolveCatalog,
  sellingUnit,
  migrateUnits,
  orderName,
  customer,
  order,
  simulateShipment,
  fulfill,
  preview,
  reminderBatch,
  setReminder,
  reminderText,
  day,
} from './core.mjs'
const e = process.env,
  demo = e.LIVE !== '1',
  port = Number(e.PORT || 4317),
  origin = 'http://127.0.0.1:' + port
if (!demo && (!e.ADMIN_PASSWORD || !e.HOOK_SECRET || !e.INSTANCE))
  throw Error('Missing live settings')
const publicUrl = !demo && e.PUBLIC_ORIGIN ? new URL(e.PUBLIC_ORIGIN) : null
if (
  publicUrl &&
  (publicUrl.protocol !== 'https:' ||
    publicUrl.origin !== e.PUBLIC_ORIGIN.replace(/\/$/, ''))
)
  throw Error('PUBLIC_ORIGIN must be an HTTPS origin')
const dbFile = e.DB_FILE || (demo ? 'bloom-demo.sqlite' : 'live.sqlite')
const db = new DatabaseSync(dbFile)
db.exec('CREATE TABLE IF NOT EXISTS crm(id INTEGER PRIMARY KEY,data TEXT)')
const save = () =>
  db.prepare('INSERT OR REPLACE INTO crm VALUES(1,?)').run(JSON.stringify(s))
let s =
  JSON.parse(db.prepare('SELECT data FROM crm').get()?.data || 'null') ||
  seed(demo)
if (s.demo !== demo) throw Error('Use separate databases')
db.exec(
  'CREATE TABLE IF NOT EXISTS unit_images(id TEXT PRIMARY KEY, data BLOB NOT NULL)',
)
migrateUnits(s)
s.automation ??= structuredClone(automationDefaults)
while (s.enabled.length < stages.length) s.enabled.push(false)
const templates = stages.map((_, i) => e['REMINDER_TEMPLATE_' + i])
const outreach = {
  demo,
  allowed: e.ALLOW_REMINDERS === '1',
  templates: templates.map((name) =>
    Boolean(name && e.TEMPLATE_URL?.startsWith('https://') && e.TEMPLATE_KEY),
  ),
}
const keys = keyStore(db, e.ADMIN_PASSWORD)
s.globalAutopilot ??= true
s.recoverySettings = { ...recovery.defaults, ...s.recoverySettings }
for (const c of s.customers)
  if (c.recovery?.checking) {
    delete c.recovery.checking
    c.recovery.uncertain = true
  }
s.policy ??= structuredClone(defaults)
s.policyDraft ??= structuredClone(s.policy)
for (const p of [s.policy, s.policyDraft]) p.rules ??= []
for (const p of [s.policy, s.policyDraft])
  p.guards ??= structuredClone(defaults.guards)
if (!s.versions?.length) snapshot(s)
s.agent ??= {
  provider: 'local',
  model: '',
  language: 'Automatic',
  tone: s.tone,
  copilot: false,
}
s.runs ??= []
for (const c of s.customers)
  for (const m of c.chat)
    if (m.role === 'agent' && !m.quality && !m.reminder && m.text)
      m.quality = { id: crypto.randomUUID(), product: 'Unknown', at: m.at }
for (const run of s.runs)
  if (run.status === 'Running') run.status = 'Interrupted'
const pending = new Map()
save()
const team = teamStore(db, e.ADMIN_PASSWORD)
function notifyCS(c, kind, route = routing(s, c, ''), reason) {
  const w = escalate(c, kind)
  const priority = route.priority || 'normal'
  const previous = w.reason
  if (!w.priority || rank[priority] >= rank[w.priority]) {
    w.priority = priority
    if (reason) w.reason = reason
  }
  w.reason ||= 'Pesan baru dalam mode Human. Balas langsung melalui Inbox.'
  if (kind === 'Handoff' || (reason && previous !== w.reason))
    recordHandoff(c, w.reason, w.priority, kind)
  c.reason = w.reason
  w.availability = route.availability
  const recipients = team
    .list()
    .filter((u) => u.enabled && u.alerts && u.phone !== c.phone)
  const event = w.event
  const link = publicUrl
    ? publicUrl.origin + '/#chat=' + c.id
    : 'Buka Inbox Bloom.'
  for (const u of recipients) {
    const status = { user: u.name, state: demo ? 'Simulated' : 'Pending' }
    w.notifications.push(status)
    if (demo) continue
    const body = {
      number: u.phone,
      text:
        'Bloom CS · ' +
        w.priority.toUpperCase() +
        ' · ' +
        w.availability +
        ' · ' +
        (kind === 'Message'
          ? 'Pesan baru untuk staf'
          : 'Percakapan dialihkan ke staf') +
        '\nAlasan: ' +
        w.reason.replace(/\s+/g, ' ').slice(0, 450) +
        '\nMohon segera tanggapi di Bloom.\n' +
        link,
    }
    post(
      e.EVOLUTION_URL + '/message/sendText/' + encodeURIComponent(e.INSTANCE),
      body,
      { apikey: e.EVOLUTION_KEY },
    )
      .then(
        () => 'Submitted',
        () => 'Failed',
      )
      .then((result) =>
        serial(() => {
          if (c.waiting?.event === event) {
            status.state = result
            save()
          }
        }),
      )
      .catch(() => {})
  }
  save()
}
function handoff(c, reason, route = routing(s, c, '')) {
  pending.delete(c.id)
  const already = c.mode === 'Human' && c.waiting?.event
  const from = c.mode
  c.mode = 'Human'
  const detail = explainReview(
    reason,
    c.chat.findLast((m) => m.role === 'customer')?.text,
  )
  const r = recovery.begin(c, detail, route)
  if (from === 'Copilot') r.manualOnly = true
  if (!already) notifyCS(c, 'Handoff', route, detail)
  else {
    c.reason = detail
    recordHandoff(c, detail, c.waiting.priority, 'Update')
  }
}
async function redirectToStaff(c, reason, route, draft = '') {
  if (c.mode !== 'Autopilot' || !s.globalAutopilot) {
    handoff(c, reason, route)
    c.draft = draft
    return
  }
  const notice =
    'Saya teruskan pertanyaan Kakak ke tim CS agar dibantu langsung oleh staf.'
  const ack = route.ack?.trim() || ''
  const message = /teruskan|alihk|hubungkan|forward|transfer/i.test(ack)
    ? ack
    : [ack, notice].filter(Boolean).join(' ')
  try {
    await send(c, message, 'agent', undefined, undefined, {
      acknowledgement: true,
    })
  } catch {
    route = { ...route, protectedReview: true }
    reason =
      explainReview(reason) +
      ' Pengiriman pemberitahuan ke pelanggan belum terkonfirmasi. Periksa WhatsApp sebelum mengirim ulang.'
  }
  handoff(c, reason, route)
  c.draft = ''
  save()
}
async function post(url, body, headers) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
  if (!r.ok)
    throw Object.assign(Error('Provider rejected request'), {
      rejected: r.status >= 400 && r.status < 500 && r.status !== 408,
    })
  return r.json()
}
async function send(
  c,
  text,
  role = 'agent',
  image,
  actor,
  { reminder = false, batch, acknowledgement = false, model } = {},
) {
  if (!text?.trim()) throw Error('Empty message')
  const photo =
    image &&
    db.prepare('SELECT data FROM unit_images WHERE id=?').get(image)?.data
  pending.delete(c.id)
  const m = {
    role,
    ...(acknowledgement ? { acknowledgement: true } : {}),
    actor: actor ? { id: actor.id, name: actor.name } : undefined,
    reminder,
    requestId: reminder ? crypto.randomUUID() : undefined,
    products: batch?.map((x) => x.o.p),
    stage: batch?.[0].kind,
    route: batch?.[0].route,
    image: photo ? image : undefined,
    text,
    at: Date.now(),
    status: demo ? 'Simulated' : 'Unconfirmed',
  }
  if (reminder) c.last = m.at
  if (role === 'agent' && !reminder) stamp(s, c, m, model)
  c.chat.push(m)
  c.draft = ''
  save()
  if (!demo) {
    try {
      if (batch?.[0].route === 'Template') {
        const result = await post(
          e.TEMPLATE_URL,
          {
            template: templates[m.stage],
            number: c.phone,
            stage: m.stage,
            orders: batch.map(({ o }) => ({
              id: o.id,
              product: orderName(o),
              url: m.stage === 2 ? o.url : undefined,
            })),
            requestId: m.requestId,
          },
          { Authorization: 'Bearer ' + e.TEMPLATE_KEY },
        )
        if (result.accepted !== true) throw Error('Template unconfirmed')
        m.text =
          'Template ' +
          templates[m.stage] +
          ' · ' +
          batch.map(({ o }) => orderName(o)).join(', ')
      } else
        await post(
          e.EVOLUTION_URL +
            (photo ? '/message/sendMedia/' : '/message/sendText/') +
            encodeURIComponent(e.INSTANCE),
          photo
            ? {
                number: c.phone,
                mediatype: 'image',
                mimetype: 'image/jpeg',
                fileName: 'product.jpg',
                media: Buffer.from(photo).toString('base64'),
                caption: text,
              }
            : { number: c.phone, text },
          { apikey: e.EVOLUTION_KEY },
        )
      m.status = 'Submitted'
    } catch (err) {
      if (err.rejected) m.status = 'Failed'
      if (!acknowledgement) handoff(c, 'Check delivery before retrying')
      throw Error(c.reason)
    }
  }
  if (!acknowledgement) complete(c, m)
  if (role === 'staff') {
    c.reason = ''
    if (c.mode === 'Human' && c.recovery) afterStaff(c)
  }
}
async function checkout(c, p, q, unitId) {
  if (!demo && (!e.CHECKOUT_URL || !e.CHECKOUT_KEY))
    throw Error('Configure checkout adapter first')
  const o = order(s, c, p, q, unitId)
  reserve(s, o)
  save()
  if (demo) o.url = origin + '/checkout/' + o.id
  else {
    const r = await post(
      e.CHECKOUT_URL,
      {
        id: o.id,
        expiresAt: o.expiresAt,
        total: o.total,
        currency: 'IDR',
        quantity: q,
        product: s.products[p].name,
        unit: o.unitLabel,
        unitId: o.unitId,
        unitPrice: o.unitPrice,
      },
      { Authorization: 'Bearer ' + e.CHECKOUT_KEY },
    )
    if (!r.url?.startsWith('https://')) throw Error('Invalid checkout link')
    if (r.expiresAt !== undefined) {
      if (!Number.isSafeInteger(r.expiresAt) || r.expiresAt <= Date.now())
        throw Error('Invalid checkout expiry')
      o.expiresAt = Math.min(o.expiresAt, r.expiresAt)
    }
    o.url = r.url
  }
  delete c.cart
  delete c.choosing
  return orderName(o) + ' × ' + o.q + ' · Complete your order: ' + o.url
}
async function sendOptions(c, answer, ticket, index = 0) {
  if (
    pending.get(c.id) !== ticket ||
    !s.globalAutopilot ||
    c.mode !== 'Autopilot'
  )
    return
  const limits = deliveryLimits(s, s.products[answer.productIndex])
  if (!index) answer = { ...answer, messages: mediaPlan(answer, c, limits) }
  const messages = answer.messages
  const part = messages[index]
  const product = s.products[answer.productIndex]
  if (
    messages.some((m) => m.unitId && !sellingUnit(product, m.unitId)?.stock)
  ) {
    pending.delete(c.id)
    await redirectToStaff(
      c,
      'Stock changed. Check available options.',
      routing(s, c, ''),
    )
    save()
    return
  }
  try {
    await send(c, part.text, 'agent', part.image, undefined, {
      model: s.agent.model || 'Rules',
    })
    if (index + 1 < messages.length) {
      pending.set(c.id, ticket)
      setTimeout(
        () => serial(() => sendOptions(c, answer, ticket, index + 1)),
        limits.delay,
      )
    }
  } finally {
    save()
  }
}
async function incoming(c, text, received = Date.now()) {
  pending.delete(c.id)
  c.chat.push({ role: 'customer', text, at: received })
  const result = await evaluate(s, c, text, received)
  const d = decision(s, c, text)
  const route = routing(s, c, text, received)
  if (c.mode === 'Human') {
    if (!c.recovery)
      recovery.begin(c, c.reason || 'Existing handoff', { recovery: 'Confirm' })
    const turn = recovery.customerTurn(
      c,
      s.recoverySettings,
      route,
      result,
      text,
      resolveCatalog(s, c, text).named.length,
      s.globalAutopilot,
      received,
    )
    if (turn === 'closed') return
    if (turn === 'resume')
      resume(
        c,
        'Pelanggan memulai permintaan pembelian baru setelah masalah selesai.',
      )
  }
  receive(c, received)
  if (result.clearCart || result.pause || result.stop || result.human)
    delete c.cart
  if (result.stop) {
    c.consent = false
    ;(c.consentHistory ??= []).push({
      at: received,
      enabled: false,
      source: 'Customer',
    })
  }
  if (result.pause) c.pause = Date.now() + 7 * day
  if (c.mode === 'Human') {
    if (route.priority === 'urgent') {
      c.reason = route.reason
      c.draft = route.ack || ''
    }
    const reason =
      route.reason || (result.sensitive ? result.reason : undefined)
    return notifyCS(
      c,
      'Message',
      route,
      reason ? explainReview(reason, text) : undefined,
    )
  }
  const auto = c.mode === 'Autopilot'
  if (auto && !s.globalAutopilot && !result.sensitive) return
  const focus = resolveCatalog(s, c, text)
  if (focus.named.length === 1 && !result.sensitive) {
    c.lastProduct = s.products.indexOf(focus.product)
    if (c.cart?.p !== c.lastProduct) delete c.cart
    if (c.choosing !== c.lastProduct) delete c.choosing
  }
  const choosingOrder =
    result.chooseUnit &&
    /\b(reorder|pesan|beli|buy|order|checkout)\b/i.test(text)
  if (choosingOrder) {
    c.choosing = result.p
    delete c.cart
    if (auto) {
      const product = s.products[result.p]
      const units = product.units.filter(
        (u) => u.stock > 0 && Number.isSafeInteger(u.price) && u.price > 0,
      )
      const resolution = resolveCatalog(s, c, text)
      const family = resolution.selected.filter((u) => units.includes(u))
      if (units.length) {
        const ticket = Symbol()
        pending.set(c.id, ticket)
        return sendOptions(
          c,
          applyRules(
            alternatives(
              s,
              product,
              family.length ? family : units,
              s.agent.language !== 'English',
            ),
            d,
          ),
          ticket,
        )
      }
    }
  }
  if (
    (auto ? s.agent.autopilot : s.agent.copilot) &&
    !result.fixed &&
    !result.sensitive &&
    !result.unavailable &&
    !choosingOrder &&
    !result.cart &&
    !result.checkout &&
    !result.stop &&
    !result.pause
  ) {
    const ticket = Symbol()
    pending.set(c.id, ticket)
    c.draft = ''
    c.reason = ''
    const generate = auto ? selectScript : draft
    generate({ ...s, decision: d }, c, text, e, keys)
      .then((a) => applyRules(a, d))
      .catch((err) => ({
        human: true,
        text: '',
        failed: true,
        reason:
          err.name === 'TimeoutError'
            ? 'Provider timed out'
            : err.message.match(
                /^Provider returned HTTP \d{3}|^No complete reply/,
              )?.[0] || 'Model request failed',
      }))
      .then((answer) =>
        serial(async () => {
          if (
            pending.get(c.id) !== ticket ||
            (auto && !s.globalAutopilot) ||
            c.mode !== (auto ? 'Autopilot' : 'Copilot')
          )
            return
          if (auto && !answer.human) {
            if (answer.productIndex !== undefined) {
              c.lastProduct = answer.productIndex
              delete c.choosing
            }
            return sendOptions(c, answer, ticket)
          }
          pending.delete(c.id)

          c.reason = answer.failed
            ? answer.reason + '. Reply manually.'
            : answer.human
              ? answer.reason || 'Review customer request'
              : 'AI draft · review before sending'
          if (answer.human) {
            await redirectToStaff(c, c.reason, route, route.ack)
            if (
              auto &&
              answer.failed &&
              s.recoverySettings.retry &&
              s.recoverySettings.enabled &&
              !c.recovery.sensitive &&
              !c.recovery.confirm &&
              !c.recovery.lock
            )
              c.recovery.retryAt = Date.now() + recovery.minute
          }
          if (!answer.human) rememberDraft(s, c, answer.text, s.agent.model)
          save()
        }),
      )
      .catch(() => {})
    return
  }
  if (result.human) {
    await redirectToStaff(
      c,
      result.reason || 'Review customer request',
      result.priority ? { ...route, ...result } : route,
      result.text,
    )
    if (s.recoverySettings.strict && result.guardReview)
      c.recovery.confirm = true
    return
  }
  if (result.cart) {
    c.cart = result.cart
    delete c.choosing
  }
  if (c.mode === 'Copilot') {
    if (result.checkout && c.cart) c.cart.confirmed = true
    rememberDraft(s, c, result.checkout ? '' : result.text)
    c.reason = result.checkout
      ? 'Cart confirmed. Use Create checkout to send the link.'
      : ''
    return
  }
  await send(
    c,
    result.checkout
      ? await checkout(c, result.p, result.q, result.unitId)
      : result.text,
    'agent',
    result.cart && !d.textOnly
      ? mediaPlan(
          {
            image: sellingUnit(s.products[result.cart.p], result.cart.unitId)
              ?.image,
          },
          c,
          deliveryLimits(s, s.products[result.cart.p]),
        )[0].image
      : undefined,
  )
}
let running
function run() {
  running ??= dispatch().finally(() => {
    running = undefined
  })
  return running
}
async function dispatch() {
  await serial(() => {
    expire(s)
    save()
    if (!demo && (!s.backupError || Date.now() - s.backupError > 3600000)) {
      try {
        dailyBackup(db, dbFile, s)
        delete s.backupError
      } catch (err) {
        s.backupError = Date.now()
        console.error('Backup failed', err.code || err.message)
      }
      save()
    }
  })
  if (!s.enabled.some(Boolean)) return
  for (const c of [...s.customers]) {
    await serial(async () => {
      const now = Date.now()
      const hold = c.waiting
        ? 'Waiting for reply'
        : pending.has(c.id)
          ? 'Pending reply'
          : ''
      const blocked = preview(s, c, now, outreach).filter(
        (x) => x.at <= now && (hold || x.reason),
      )
      const reasons = blocked.map((x) => ({
        order: x.o.id,
        kind: x.kind,
        reason: hold || x.reason,
      }))
      const previous = s.holds?.[c.id] || []
      if (JSON.stringify(previous) !== JSON.stringify(reasons)) {
        ;(s.holds ??= {})[c.id] = reasons
        for (const item of reasons) {
          if (
            !previous.some(
              (x) =>
                x.order === item.order &&
                x.kind === item.kind &&
                x.reason === item.reason,
            )
          ) {
            ;(s.suppressions ??= []).unshift({
              ...item,
              customer: c.id,
              at: now,
            })
          }
        }
        if (s.suppressions?.length > 1000) s.suppressions.length = 1000
        save()
      }
      if (hold) return
      const batch = reminderBatch(s, c, Date.now(), outreach)
      if (!batch.length) return
      for (const { o, kind } of batch) o.sent.push(kind)
      try {
        await send(c, reminderText(s, batch), 'agent', undefined, undefined, {
          reminder: true,
          batch,
        })
      } catch {
        /* Delivery status and handoff were recorded by send. */
      } finally {
        save()
      }
    })
  }
}
function audit(user, b, status) {
  if (
    ![
      'backup',
      'recoverySettings',
      'recoveryControl',
      'complaint',
      'closePilot',
      'startPilot',
      'mode',
      'staffAccount',
      'consent',
      'schedule',
      'automation',
      'globalAutopilot',
      'toggle',
      'verify',
      'refund',
      'address',
      'resolveReturn',
      'shipment',
      'fulfill',
      'replace',
      'cancel',
      'checkout',
      'agent',
      'forget',
      'saveBrief',
      'restoreBrief',
      'publishBrief',
      'publish',
      'releaseRules',
      'rollbackRules',
      'decide',
      'resolveIssue',
      'publishProductRules',
      'product',
      'run',
    ].includes(b.action)
  )
    return
  const target =
    s.products.find((p) => p.id === b.productId)?.id ||
    s.orders.find((o) => o.id === b.order)?.id ||
    (['mode', 'consent', 'complaint', 'checkout', 'schedule'].includes(b.action)
      ? s.customers.find((c) => c.id === b.id)?.id
      : undefined)
  let detail = ''
  if (status === 'Completed') {
    if (b.action === 'mode') detail = b.mode
    if (b.action === 'staffAccount') detail = b.username
    if (b.action === 'globalAutopilot') detail = String(s.globalAutopilot)
    if (b.action === 'toggle')
      detail = stages[b.k][0] + (s.enabled[b.k] ? ' on' : ' off')
    if (b.action === 'complaint')
      detail = s.customers.find((c) => c.id === b.id).chat[b.k].complaint
        ? 'Flagged'
        : 'Cleared'
  }
  ;(s.audit ??= []).unshift({
    at: Date.now(),
    actor: user.username,
    action: b.action,
    target,
    detail,
    status,
  })
  if (s.audit.length > 1000) s.audit.length = 1000
}
async function action(b, user) {
  if (
    user.role !== 'admin' &&
    ![
      'mode',
      'recoveryControl',
      'consent',
      'send',
      'checkout',
      'suggest',
      'add',
      'address',
      'shipment',
      'fulfill',
      'schedule',
      'rehearse',
      'regression',
      'gradeInbox',
      'gradeCase',
      'complaint',
    ].includes(b.action)
  )
    throw Error('Administrator access required')
  const c = s.customers.find((x) => x.id === b.id),
    o = s.orders.find((x) => x.id === b.order)
  switch (b.action) {
    case 'complaint': {
      const m = c?.chat[b.k]
      if (!Number.isSafeInteger(b.k) || m?.role !== 'customer')
        throw Error('Select an inbound message')
      m.complaint = !m.complaint
      if (m.complaint && c.recovery) c.recovery.sensitive = true
      return
    }
    case 'startPilot':
      startPilot(s, b)
      return
    case 'closePilot':
      closePilot(s)
      return
    case 'backup':
      save()
      s.lastBackup = backup(db, dbFile)
      delete s.backupError
      return
    case 'rehearse': {
      if (b.cmd !== 'capture') return rehearse(s, user, b)
      const lab = await rehearse(s, user, { ...b, cmd: 'view' })
      if (lab.version !== b.version || !lab.events.length)
        throw Error('Refresh or start a scenario first')
      const id = crypto.randomUUID()
      s.runs.unshift({
        id,
        title: 'Rehearsal · ' + lab.kind,
        product: 'Sample',
        revision: 'Guided v1',
        status: 'Complete',
        at: Date.now(),
        model: 'Offline',
        fingerprint: lab.version.slice(0, 12),
        results: [
          {
            number: 1,
            source: 'Rehearsal',
            text: lab.kind + ' · ' + lab.actions.length + ' steps',
            criteria:
              'Check quotes, confirmation, delivery, holds and repeat timing.',
            expected: 'Staff review',
            actual: lab.step,
            verdict: 'Captured',
            output: lab.events
              .map((x) => new Date(x.at).toISOString() + ' · ' + x.text)
              .join('\n'),
          },
        ],
      })
      return { runId: id }
    }
    case 'benchmark': {
      if (!demo) throw Error('Demo only')
      const run = await benchmark()
      s.runs.unshift(run)
      return { runId: run.id }
    }
    case 'resolveIssue':
      return resolveIssue(s, b, user)
    case 'regression':
      return regression(s, b, user)
    case 'propose':
      return propose(s, b, user, e, keys)
    case 'decide':
      return decide(s, b, user)
    case 'gradeInbox':
      return gradeInbox(c, b, user)
    case 'releaseRules':
      release(s, b, user)
      pending.clear()
      return
    case 'rollbackRules':
      rollback(s, b, user)
      pending.clear()
      return
    case 'coreSuite': {
      if (s.suites?.some((x) => x.core && x.productId === b.productId))
        throw Error('Core suite already exists. Edit the existing cases.')
      const p = s.products.find((x) => x.id === b.productId)
      const result = saveSuite(s, {
        productId: p.id,
        title: p.name + ' / Core v1',
        scenarios: JSON.stringify(coreCases(p.name, s.demo)),
      })
      s.suites.at(-1).core = true
      return result
    }
    case 'suite':
      return saveSuite(s, b)
    case 'gradeCase':
      score(s, b, user)
      return
    case 'compareRules':
    case 'startRun': {
      if (s.runs.some((r) => r.status === 'Running'))
        throw Error('An evaluation is already running')
      const jobs = b.action === 'compareRules' ? pair(s, b) : [createRun(s, b)]
      if (b.action === 'compareRules') {
        const [base, candidate] = jobs
        ;(s.releaseSnapshots ??= {})[candidate.run.id] = {
          catalog: base.state.products,
          agent: base.state.agent,
          baseline: base.state.policy,
          candidate: candidate.state.policy,
        }
      }
      for (const job of jobs) s.runs.unshift(job.run)
      save()
      setImmediate(async () => {
        for (const job of jobs)
          try {
            await executeRun(job, b.model === 'on', e, keys, save)
          } catch {
            job.run.status = 'Interrupted'
            save()
          }
      })
      return { runId: jobs.at(-1).run.id }
    }
    case 'serviceHours':
      s.policyDraft.hours = schedule(b)
      return
    case 'escalation':
      saveEscalation(s, b)
      return
    case 'brand':
      saveBrand(s, b)
      return
    case 'importPages':
      return importPages(s, b)
    case 'knowledgeFact':
      return updateFact(s, b, user)
    case 'documentPage': {
      const doc = s.documents?.find((d) => d.id === b.doc)
      if (!doc) throw Error('Missing source')
      return {
        pages: doc.pages,
        history: s.factHistory?.filter((f) => f.doc === b.doc) || [],
      }
    }
    case 'staffAccount':
      team.saveUser(b)
      return
    case 'globalAutopilot':
      if (typeof b.enabled !== 'boolean') throw Error('Choose on or off')
      s.globalAutopilot = b.enabled
      if (!b.enabled) {
        for (const chat of s.customers) {
          if (chat.mode === 'Autopilot' || chat.mode === 'Human')
            pending.delete(chat.id)
          if (chat.recovery) delete chat.recovery.retryAt
        }
      }
      break
    case 'add':
      if (!/^\d{8,15}$/.test(b.phone))
        throw Error('Use 8–15 digits with country code')
      customer(s, b.name, b.phone)
      break
    case 'saveBrief':
    case 'restoreBrief':
    case 'publishBrief':
      changeBrief(s, b, user)
      if (b.action === 'publishBrief') pending.clear()
      return
    case 'product': {
      const old = s.products[b.index]?.units ?? []
      const product = saveProduct(s, b, db)
      pending.clear()
      save()
      for (const u of old)
        if (
          u.image &&
          !product.units.some((x) => x.image === u.image) &&
          !s.customers.some((x) => x.chat.some((m) => m.image === u.image))
        )
          db.prepare('DELETE FROM unit_images WHERE id=?').run(u.image)
      break
    }
    case 'recoverySettings':
      s.recoverySettings = recovery.settings(b, team.list())
      if (!s.recoverySettings.retry || !s.recoverySettings.enabled)
        for (const chat of s.customers)
          if (chat.recovery) delete chat.recovery.retryAt
      break
    case 'recoveryControl': {
      if (c?.mode !== 'Human') throw Error('Refresh the conversation')
      const r =
        c.recovery ||
        recovery.begin(c, c.reason || 'Existing handoff', {
          recovery: 'Confirm',
        })
      if (b.mode === 'lock') {
        pending.delete(c.id)
        r.lock = true
        delete r.retryAt
      } else if (b.mode === 'unlock') r.lock = false
      else if (b.mode === 'extend') {
        r.extension = (r.extension || 0) + 30 * recovery.minute
        delete r.retryAt
      } else if (b.mode === 'resolve') {
        if (r.lock) throw Error('Unlock first')
        if (c.waiting?.count) throw Error('Reply to the waiting customer first')
        recovery.finish(
          c,
          false,
          user.name + ' confirmed resolution and resumed Autopilot.',
        )
        break
      } else throw Error('Unknown control')
      recordHandoff(c, user.name + ' · ' + b.mode, 'normal', 'Control')
      break
    }
    case 'mode':
      if (c.mode === 'Human' && b.mode !== 'Human') {
        if (c.recovery?.lock) throw Error('Unlock first')
        if (c.recovery?.sensitive || c.recovery?.confirm)
          throw Error('Confirm resolution in the handoff panel first')
        if (['Autopilot', 'Copilot'].includes(b.mode))
          recovery.finish(
            c,
            false,
            user.name + ' · ' + b.mode,
            Date.now(),
            b.mode,
          )
      }
      pending.delete(c.id)
      if (!['Human', 'Autopilot', 'Copilot'].includes(b.mode))
        throw Error('Unknown mode')
      if (b.mode === 'Human' && c.mode !== 'Human') {
        const reason =
          'Percakapan diambil alih secara manual oleh ' + user.name + '.'
        const r = recovery.begin(c, reason)
        if (c.mode === 'Copilot') r.manualOnly = true
        if (c.waiting) notifyCS(c, 'Handoff', undefined, reason)
        else recordHandoff(c, reason, 'normal', 'Handoff')
      }
      c.mode = b.mode
      c.reason = b.mode === 'Human' ? c.waiting?.reason || '' : ''
      c.draft = ''
      s.log.push({ id: c.id, mode: c.mode, at: Date.now() })
      break
    case 'schedule':
      setReminder(s, c, o, b.at, b.source)
      break
    case 'inactivity':
      if (!Number.isSafeInteger(b.days) || b.days < 1 || b.days > 3650)
        throw Error('Invalid inactivity period')
      s.inactiveDays = b.days
      break
    case 'automation':
      s.automation = settings(b)
      break
    case 'verify':
    case 'refund':
      if (b.action === 'refund' && demo && o?.shipment?.status === 'Returned')
        throw Error('Resolve the return first')
      if (b.restock === 'on' && o?.restocked && !o.refunded)
        throw Error('Already restocked')
      reconcile(
        s,
        o,
        {
          ...b,
          status: b.action === 'verify' ? 'paid' : 'refund',
          currency: 'IDR',
          total: o.total,
          restock: b.restock === 'on',
        },
        user.username,
      )
      break
    case 'replace': {
      if (!o.cancelled || o.review || o.paid || o.replacedBy)
        throw Error('Cannot replace this order')
      const unit = sellingUnit(s.products[o.p], o.unitId)
      if (!unit || unit.price !== o.unitPrice)
        throw Error('Price changed. Confirm a new cart first.')
      const buyer = s.customers.find((x) => x.id === o.customer)
      if (
        s.orders.some(
          (x) =>
            x.customer === o.customer &&
            x.p === o.p &&
            !x.cancelled &&
            x.at >= o.at,
        )
      )
        throw Error('A newer order exists')
      const text = await checkout(buyer, o.p, o.q, o.unitId)
      o.replacedBy = s.orders[0].id
      await send(buyer, text, 'staff', undefined, user)
      break
    }
    case 'consent':
      c.consent = !c.consent
      ;(c.consentHistory ??= []).push({
        at: Date.now(),
        enabled: c.consent,
        source: 'Staff',
      })
      break
    case 'send':
      await send(c, b.text, 'staff', undefined, user)
      break
    case 'simulate':
      if (!demo) throw Error('Demo only')
      await incoming(c, b.text)
      break
    case 'sampleDraft':
      seedIndonesianDraft(s)
      return
    case 'rule':
      changeRule(s, b)
      return
    case 'itemGuards':
      saveProductGuards(s, b)
      return
    case 'guards':
      s.policyDraft.guards = guards(b)
      return
    case 'instructions':
      s.policyDraft.instructions = fields(defaults.instructions, b)
      return
    case 'publishProductRules':
      checkDirectPublish(s, b.productId)
      publishProductRules(s, b.productId)
      pending.clear()
      return
    case 'publish':
      if (!b.version) checkDirectPublish(s)
      publish(s, b.version)
      pending.clear()
      return
    case 'agent':
      s.agent = configure(b, e, keys)
      pending.clear()
      break
    case 'forget':
      keys.remove(b.provider)
      if (s.agent.provider === b.provider) {
        s.agent.provider = 'local'
        s.agent.copilot = false
        s.agent.autopilot = false
        s.agent.model = ''
        pending.clear()
      }
      break
    case 'compare': {
      const lines = b.scenario.trim().split(/\n+/)
      if (lines.length > 20 || !lines[0] || b.scenario.length > 4000)
        throw Error('Use up to 20 turns and 4000 characters')
      return {
        published: await replay(s, lines),
        draft: await replay({ ...s, policy: s.policyDraft }, lines),
      }
    }
    case 'previewBrief':
    case 'play': {
      const preview = b.action === 'previewBrief'
      const state = preview
        ? changeBrief(s, b, user)
        : b.revision === 'draft'
          ? { ...s, policy: s.policyDraft }
          : s
      const client = preview
        ? {
            id: 'sample',
            chat: [],
            lastProduct: state.products.findIndex((x) => x.id === b.productId),
          }
        : c || { id: 'sample', chat: [] }
      const d = decision(state, client, b.text)
      const check = await evaluate(state, client, b.text)
      if (check.sensitive || check.fixed)
        return {
          ...check,
          source: check.source || check.reason || 'Safety review',
        }
      if (s.agent.autopilot && b.preview === 'auto') {
        const rules = check
        if (
          rules.sensitive ||
          rules.unavailable ||
          rules.stop ||
          rules.pause ||
          rules.cart ||
          rules.checkout ||
          (rules.chooseUnit &&
            /\b(reorder|pesan|beli|buy|order|checkout)\b/i.test(b.text))
        )
          return { ...rules, source: 'Sales rules' }
        const answer = applyRules(
          await selectScript(
            { ...state, decision: d },
            client,
            b.text,
            e,
            keys,
          ),
          d,
        )
        if (answer.human)
          return { ...answer, source: answer.reason || 'Review' }
        const messages = mediaPlan(
          answer,
          client,
          deliveryLimits(state, state.products[answer.productIndex]),
        )
        return {
          ...answer,
          messages: answer.messages ? messages : undefined,
          image: messages[0].image,
          source: s.agent.model,
        }
      }
      return await draft({ ...state, decision: d }, client, b.text, e, keys)
    }
    case 'suggest': {
      const text = c.chat.findLast((m) => m.role === 'customer')?.text
      if (!text) throw Error('No customer message yet')
      const check = await evaluate(s, c, text)
      if (check.fixed) return check
      if (check.sensitive) throw Error(explainReview(check.reason, text))
      const suggestion = await draft(
        { ...s, decision: decision(s, c, text) },
        c,
        text,
        e,
        keys,
      )
      if (suggestion.text && !suggestion.human && !suggestion.checkout)
        rememberDraft(s, c, suggestion.text, s.agent.model)
      return suggestion
    }
    case 'checkout':
      await send(
        c,
        await checkout(c, b.p, b.q, b.unitId),
        'staff',
        undefined,
        user,
      )
      break
    case 'address':
      return correctAddress(s, o, b, user.username)
    case 'resolveReturn':
      return resolveReturn(s, o, b, user.username)
    case 'shipment': {
      if (simulateShipment(s, o, b.status, b.version)) {
        const buyer = s.customers.find((x) => x.id === o.customer)
        handoff(
          buyer,
          'Shipment ' +
            o.shipment.tracking +
            ' · ' +
            b.status +
            ' · review required',
        )
        buyer.recovery.lock = true
      }
      break
    }
    case 'fulfill':
      if (demo) throw Error('Use simulated delivery')
      fulfill(o)
      break
    case 'cancel':
      closeCheckout(s, o, 'Cancelled', user.username)
      break
    case 'toggle':
      if (!demo && e.ALLOW_REMINDERS !== '1')
        throw Error('Live outreach disabled in server configuration')
      if (!Number.isInteger(b.k) || !stages[b.k]) throw Error('Unknown stage')
      s.enabled[b.k] = !s.enabled[b.k]
      break
    default:
      throw Error('Unknown action')
  }
}
let queue = Promise.resolve()
function serial(fn) {
  const task = queue.then(fn)
  queue = task.catch(() => {})
  return task
}
setInterval(
  () =>
    serial(tickRecovery).catch(() => console.error('Recovery check failed')),
  15000,
)
setInterval(() => run().catch((err) => console.error(err.message)), 60000)
createServer(async (req, res) => {
  function out(data, status = 200, type = 'application/json') {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    })
    res.end(type === 'application/json' ? JSON.stringify(data) : data)
  }
  try {
    const path = req.url
    const arrived = Date.now()
    const token = req.headers.cookie
      ?.split(/;\s*/)
      .find((x) => x.startsWith('crm='))
      ?.slice(4)
    if (
      req.method === 'GET' &&
      ['/pdf.mjs', '/pdf.worker.mjs'].includes(path)
    ) {
      if (team.current(token)?.role !== 'admin') return out({}, 403)
      return out(
        readFileSync('node_modules/pdfjs-dist/build' + path),
        200,
        'text/javascript',
      )
    }
    if (req.method === 'GET' && /^\/images\/[a-f0-9-]{36}$/.test(path)) {
      if (!team.current(token)) return out({}, 401)
      const image = db
        .prepare('SELECT data FROM unit_images WHERE id=?')
        .get(path.slice(8))
      return image ? out(image.data, 200, 'image/jpeg') : out({}, 404)
    }
    if (
      [
        '/',
        '/app.js',
        '/style.css',
        '/core.mjs',
        '/automation.mjs',
        '/payments.mjs',
        '/pilot.mjs',
        '/analytics.mjs',
      ].includes(path) ||
      path.startsWith('/checkout/')
    ) {
      const file = [
        '/core.mjs',
        '/automation.mjs',
        '/payments.mjs',
        '/pilot.mjs',
        '/analytics.mjs',
      ].includes(path)
        ? 'src' + path
        : path === '/app.js' || path === '/style.css'
          ? 'assets' + path
          : 'assets/index.html'
      return out(
        readFileSync(file),
        200,
        file.endsWith('html')
          ? 'text/html; charset=utf-8'
          : file.endsWith('css')
            ? 'text/css'
            : 'text/javascript',
      )
    }
    if (
      req.method !== 'POST' ||
      req.headers['content-type']?.split(';')[0] !== 'application/json'
    )
      return out({}, 404)
    let raw = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      raw += part
      if (raw.length > (path === '/action' ? 12000000 : 500000))
        throw Error('Upload too large. Save fewer images at once.')
    }
    const b = JSON.parse(raw)
    const local =
      req.headers.host === '127.0.0.1:' + port && req.headers.origin === origin
    const remote =
      publicUrl &&
      req.headers.host === publicUrl.host &&
      req.headers.origin === publicUrl.origin
    if (!local && !remote && path !== '/evolution' && path !== '/payment')
      return out({}, 403)
    if (path === '/cs-queue') {
      if (!team.current(token)) return out({}, 401)
      return out(queueFor(s))
    }
    if (path === '/action' && b.action === 'run') {
      const operator = team.current(token)
      if (operator?.role !== 'admin') return out({}, 403)
      await run()
      await serial(() => {
        audit(operator, b, 'Completed')
        save()
      })
      return out({})
    }
    await serial(async () => {
      try {
        expire(s)
        if (path === '/evolution' || path === '/payment') {
          if (demo || req.headers.authorization !== 'Bearer ' + e.HOOK_SECRET)
            return out({}, 403)
          if (path === '/payment') {
            const o = s.orders.find((x) => x.id === b.id)
            reconcile(s, o, b)
          } else {
            const d = b.data,
              k = d?.key,
              jid = [k?.remoteJid, k?.remoteJidAlt, d?.senderPn].find((x) =>
                /^\d+@s\.whatsapp\.net$/.test(x),
              ),
              phone = jid?.split('@')[0],
              text =
                d?.message?.conversation ||
                d?.message?.extendedTextMessage?.text
            if (
              b.instance !== e.INSTANCE ||
              b.event !== 'messages.upsert' ||
              !k?.id ||
              k.fromMe ||
              !jid ||
              !/@(s\.whatsapp\.net|lid)$/.test(k.remoteJid) ||
              s.seen.includes(k.id)
            )
              return out({})
            const c =
              s.customers.find((x) => x.phone === phone) ||
              customer(s, d.pushName || b.pushName || phone, phone)
            const timestamp = Number(d.messageTimestamp) * 1000
            if (
              Number.isSafeInteger(timestamp) &&
              timestamp > 0 &&
              timestamp <= arrived
            )
              c.sessionAt = Math.max(c.sessionAt || 0, timestamp)
            s.seen.push(k.id)
            try {
              await incoming(c, text || '[Unsupported attachment]', arrived)
            } catch {
              handoff(c, 'Integration failure. Review thread.')
            }
          }
          return out({})
        }

        if (path === '/public' && demo) {
          const o = s.orders.find((x) => x.id === b.id)
          if (!o) throw Error('Checkout unavailable')
          if (b.event || b.pay) simulateCheckout(s, o, b.event || 'pay')
          if (o.cancelled)
            return out({ closed: o.closed || 'Cancelled', review: !!o.review })
          return out({
            name: orderName(o),
            expiresAt: o.expiresAt,
            declined: o.audit?.at(-1)?.type === 'Declined',
            refunded: o.refunded,
            total: o.total,
            q: o.q,
            paid: o.paid,
          })
        }
        if (path === '/login' || path === '/logout') {
          const login = path === '/login'
          const next = login ? team.login(b) : ''
          if (login && !next) return out({}, 401)
          team.logout(token)
          res.setHeader(
            'Set-Cookie',
            'crm=' +
              next +
              '; HttpOnly; SameSite=Strict; Path=/' +
              (remote ? '; Secure' : '') +
              (login ? '' : '; Max-Age=0'),
          )
          return out({})
        }
        const user = team.current(token)
        if (!user) return out({}, 401)
        if (path === '/whatsapp' && user.role !== 'admin') return out({}, 403)
        if (path === '/whatsapp' && !demo) {
          const get = async (route) => {
            const r = await fetch(
              e.EVOLUTION_URL +
                '/instance/' +
                route +
                '/' +
                encodeURIComponent(e.INSTANCE),
              {
                headers: { apikey: e.EVOLUTION_KEY },
                signal: AbortSignal.timeout(12000),
              },
            )
            if (!r.ok)
              throw Error('Evolution API unavailable (' + r.status + ')')
            return r.json()
          }
          const state = (await get('connectionState')).instance.state
          if (!b.pair || state === 'open') return out({ state })
          const qr = (await get('connect')).base64
          return out({
            state,
            qr: qr?.startsWith('data:image/png;base64,') ? qr : null,
          })
        }
        if (path === '/evaluation')
          return out({
            issues,
            comparison: compareRelease(
              s,
              s.runs.find((x) => x.id === b.runId) || s.runs[0],
            ),
            releases: (s.releases || []).map(
              ({ id, product, version, reviewers, by, rolledBack, at }) => ({
                id,
                product,
                version,
                reviewers,
                by,
                rolledBack,
                at,
                current: s.versions.length === version,
              }),
            ),
            summary: summary(s),
            queue: workQueue(s),
            proposals: s.proposals || [],
            suites: user.role === 'admin' ? s.suites || [] : [],
            runs: s.runs.map(({ id, title, at, revision, status }) => ({
              id,
              title,
              at,
              revision,
              status,
            })),
            run: s.runs.find((x) => x.id === b.runId) || s.runs[0],
          })
        if (path === '/state')
          return out({
            ...(user.role === 'admin'
              ? s
              : {
                  demo: s.demo,
                  enabled: s.enabled,
                  inactiveDays: s.inactiveDays,
                  customers: s.customers,
                  orders: s.orders,
                  globalAutopilot: s.globalAutopilot,
                  agent: {
                    provider: s.agent.provider,
                    autopilot: s.agent.autopilot,
                    copilot: s.agent.copilot,
                  },
                }),
            issues,
            rehearsals: undefined,
            documents:
              user.role === 'admin'
                ? s.documents?.map(({ id, productId, title, pages, at }) => ({
                    id,
                    productId,
                    title,
                    count: pages.length,
                    at,
                    prices: [
                      ...new Set(
                        pages.join(' ').match(/\bRp\.?\s*[0-9][0-9.]*/gi) || [],
                      ),
                    ].slice(0, 30),
                  }))
                : undefined,
            runs: undefined,
            suites: undefined,
            factHistory: undefined,
            factTypes,
            signInRequired: !!e.ADMIN_PASSWORD,
            user,
            recoveryStats: recovery.metrics(s),
            recoveryStatus: Object.fromEntries(
              s.customers
                .filter((c) => c.mode === 'Human')
                .map((c) => [
                  c.id,
                  recovery.status(c, s.recoverySettings, s.globalAutopilot),
                ]),
            ),
            backupAvailable: user.role === 'admin' && dbFile !== ':memory:',
            team: user.role === 'admin' ? team.list() : undefined,
            canLoadSample:
              JSON.stringify(s.policyDraft) === JSON.stringify(defaults),
            versions: s.versions.map(({ version, at }) => ({ version, at })),
            products: b.unitPricing
              ? s.products
              : s.products.map(legacyProduct),
            providers: user.role === 'admin' ? options(e, keys) : [],
            outreach,
            automation: s.automation,
            generating: Array.from(pending.keys()),
            checkout: !!e.CHECKOUT_URL && !!e.CHECKOUT_KEY,
            connected: !!e.EVOLUTION_URL && !!e.EVOLUTION_KEY,
          })
        if (path === '/action') {
          try {
            const result = await action(b, user)
            audit(user, b, 'Completed')
            return out(result || {})
          } catch (error) {
            audit(user, b, 'Rejected')
            throw error
          }
        }
        return out({}, 404)
      } finally {
        save()
      }
    })
  } catch (err) {
    out({ error: err.message }, 400)
  }
}).listen(port, e.BIND_ADDRESS || '127.0.0.1', () => console.log(origin))

async function replay(state, lines) {
  const c = { id: 'synthetic', chat: [] },
    out = []
  state = { ...state, orders: [] }
  for (const text of lines) {
    const d = decision(state, c, text),
      r = await evaluate(state, c, text),
      match = resolveCatalog(state, c, text)
    const product = match.product
    const protectedTurn =
      r.sensitive ||
      r.fixed ||
      r.stop ||
      r.pause ||
      r.cart ||
      r.checkout ||
      r.unavailable
    const lookup = !protectedTurn && !d.strategy && packLookup(state, c, text)
    const answer = applyRules(lookup || r, d)
    const model = !protectedTurn && !lookup
    const sends =
      model || answer.human
        ? []
        : mediaPlan(answer, c, deliveryLimits(state, product))
    out.push({
      turn: text,
      intent: d.intent || 'Default',
      source: product
        ? product.name +
          ' · knowledge v' +
          product.revision +
          ' · ' +
          product.id
        : 'Catalog',
      guidance: d.instructions,
      action: model
        ? 'Needs model preview'
        : answer.human
          ? 'Review'
          : r.checkout
            ? 'Confirmed checkout'
            : r.cart
              ? 'Confirm cart'
              : 'Reply',
      reason: [
        answer.priority,
        answer.availability,
        answer.reason,
        answer.human && answer.text,
      ]
        .filter(Boolean)
        .join(' · '),
      units: match.selected.map((u) => u.label + ' · ' + u.id),
      sends: sends.map((m) => ({
        text: m.text,
        photo: m.image,
        blocked: m.blocked,
      })),
    })
    if (answer.human) break
    if (product) c.lastProduct = state.products.indexOf(product)
    if (r.cart) c.cart = r.cart
    c.chat.push(
      { role: 'customer', text },
      ...sends.map((m) => ({ ...m, role: 'agent', at: Date.now() })),
    )
  }
  return out
}

function afterStaff(c) {
  const r = c.recovery,
    cfg = s.recoverySettings
  recovery.staffReply(c, cfg, Date.now())
  if (cfg.summary) r.summary = staffSummary(c)
  else delete r.summary
  if (
    !cfg.enabled ||
    !s.globalAutopilot ||
    !cfg.assess ||
    !s.agent.autopilot ||
    r.pending ||
    r.confirm ||
    r.sensitive ||
    r.manualOnly ||
    r.lock
  )
    return
  const ticket = (r.checking = crypto.randomUUID())
  assessResolution(s, c, e, keys)
    .catch(() => false)
    .then((resolved) =>
      serial(() => {
        if (c.recovery !== r || r.checking !== ticket) return
        delete r.checking
        r.resolved = resolved
        r.uncertain = !resolved
        save()
      }),
    )
    .catch(() => {})
}
function staffAlert(c, message, supervisor = false, existing) {
  const recipients = team
    .list()
    .filter(
      (u) =>
        u.enabled &&
        u.alerts &&
        u.phone !== c.phone &&
        (!supervisor || u.id === s.recoverySettings.supervisor),
    )
  const link = publicUrl
    ? publicUrl.origin + '/#chat=' + c.id
    : 'Buka Inbox Bloom.'
  const note =
    existing ||
    recordHandoff(
      c,
      message +
        (supervisor && !recipients.length
          ? ' · Supervisor WhatsApp belum diatur.'
          : ''),
      supervisor ? 'urgent' : 'normal',
      'Alert',
    )
  if (demo) return
  for (const u of recipients) {
    post(
      e.EVOLUTION_URL + '/message/sendText/' + encodeURIComponent(e.INSTANCE),
      { number: u.phone, text: 'Bloom CS · ' + message + '\n' + link },
      { apikey: e.EVOLUTION_KEY },
    )
      .catch(() =>
        serial(() => {
          note.reason += ' · WhatsApp gagal terkirim.'
          save()
        }),
      )
      .catch(() => {})
  }
}
function resume(c, message) {
  recovery.finish(c, true, message)
  if (s.recoverySettings.notify)
    staffAlert(c, 'Autopilot aktif kembali.', false, c.handoffs.at(-1))
}
function retryProvider(c, now) {
  const r = c.recovery
  const due = r.retryAt
  delete r.retryAt
  const text = c.chat.findLast((m) => m.role === 'customer')?.text
  if (
    now - due > recovery.minute ||
    !text ||
    !c.waiting ||
    !s.agent.autopilot ||
    !s.recoverySettings.retry ||
    r.lock ||
    r.staff ||
    r.confirm ||
    r.sensitive ||
    r.manualOnly
  )
    return
  const d = decision(s, c, text)
  const ticket = Symbol()
  pending.set(c.id, ticket)
  const cfg = s.recoverySettings,
    policy = s.policy
  selectScript({ ...s, decision: d }, c, text, e, keys)
    .then((a) => applyRules(a, d))
    .catch(() => null)
    .then((answer) =>
      serial(async () => {
        if (pending.get(c.id) !== ticket) return
        pending.delete(c.id)
        if (
          c.recovery !== r ||
          r.lock ||
          r.sensitive ||
          r.confirm ||
          r.staff ||
          r.extension ||
          !s.globalAutopilot ||
          cfg !== s.recoverySettings ||
          policy !== s.policy ||
          !c.waiting ||
          c.mode !== 'Human'
        )
          return
        if (!answer || answer.human || (await evaluate(s, c, text)).human) {
          recordHandoff(
            c,
            'Provider retry needs staff review.',
            'normal',
            'Update',
          )
          save()
          return
        }
        resume(c, 'Provider tersedia kembali. Melanjutkan balasan tertunda.')
        if (answer.productIndex !== undefined)
          c.lastProduct = answer.productIndex
        pending.set(c.id, ticket)
        await sendOptions(c, answer, ticket)
      }),
    )
    .catch(() => {})
}
function tickRecovery() {
  const now = Date.now(),
    cfg = s.recoverySettings
  let changed = false
  for (const c of s.customers) {
    const r = c.recovery
    if (!r || c.mode !== 'Human') continue
    const alert = recovery.alertDue(c, cfg, now)
    if (alert) {
      c.waiting[alert] = now
      if (alert === 'supervised') c.waiting.priority = 'urgent'
      staffAlert(
        c,
        alert === 'supervised'
          ? 'Eskalasi supervisor · pelanggan belum dijawab.'
          : 'Pengingat CS · pelanggan menunggu jawaban.',
        alert === 'supervised',
      )
      changed = true
    }
    if (!s.globalAutopilot || !cfg.enabled) continue
    if (r.retryAt <= now) {
      retryProvider(c, now)
      changed = true
    }
    if (recovery.status(c, cfg, true, now).due <= now) {
      resume(
        c,
        r.closed && !r.idleOnly
          ? 'Autopilot aktif kembali setelah konfirmasi pelanggan.'
          : 'Autopilot aktif kembali setelah balasan staf dan masa tunggu.',
      )
      changed = true
    }
  }
  if (changed) save()
}
