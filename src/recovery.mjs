import { recordHandoff } from './escalation.mjs'
export const minute = 60000
export const defaults = {
  enabled: true,
  idle: 30,
  closure: 5,
  remind: 10,
  escalate: 30,
  intent: true,
  assess: true,
  notify: true,
  summary: true,
  strict: true,
  retry: true,
  supervisor: '',
}
export function settings(b, team) {
  const cfg = {}
  for (const [key, value] of Object.entries(defaults)) {
    if (typeof value === 'boolean') cfg[key] = b[key] === 'on'
    else if (typeof value === 'number') {
      const n = Number(b[key])
      if (!Number.isInteger(n) || n < 1 || n > 10080)
        throw Error('Choose 1–10080 minutes')
      cfg[key] = n
    }
  }
  if (cfg.escalate <= cfg.remind)
    throw Error('Supervisor alert must follow the first reminder')
  if (
    b.supervisor &&
    !team.some((u) => u.id === b.supervisor && u.enabled && u.alerts)
  )
    throw Error('Select an active WhatsApp alert recipient')
  cfg.supervisor = b.supervisor || ''
  return cfg
}
const pendingWork =
  /\b(cek dulu|cek ya|cek dahulu|saya cek|kami cek|kami akan|akan kami|mohon tunggu|tunggu|sebentar|sedang|nanti|belum|menunggu|proses|investigasi|follow up|pending|wait|checking|looking into|will check|will get back|let me check|on hold)\b/i
const closing =
  /^(?:(?:ya|ok(?:e|ay)?|sip|siap|kak|baik|makasih|terima kasih|thanks|thank you|sudah jelas|sudah selesai|sudah beres|sudah diterima|resolved|all clear|that helps|got it|sudah paham|sudah cukup|sudah terjawab|sudah sampai|sudah mengerti)\s*)+$/i
const risk =
  /keluhan|pengembalian|kesehatan|medis|medical|refund|complaint|komplain|alerg|pusing|mual|muntah|sesak|ruam|reaksi|efek samping|sakit|diare|rusak|kecewa|darurat|damaged|rash|adverse|delivery before retrying|integration failure/i
export function begin(c, reason, route = {}, at = Date.now()) {
  const r = (c.recovery ??= { start: at, index: c.chat.length, reason })
  if (
    route.protectedReview ||
    route.priority === 'urgent' ||
    risk.test(
      reason + ' ' + (c.chat.findLast((m) => !m.acknowledgement)?.text || ''),
    )
  )
    r.sensitive = true
  if (route.recovery === 'Confirm') r.confirm = true
  if (route.recovery === 'Lock') r.lock = true
  if (route.recovery === 'Idle') r.idleOnly = true
  return r
}
export function needsProtection(text) {
  return risk.test(text)
}
export function status(c, cfg, global, now = Date.now()) {
  const r = c.recovery
  const hold = (label) => ({ label })
  if (!r) return hold('Existing handoff · staff review required')
  if (r.lock) return hold('Locked to human')
  if (!global || !cfg.enabled || r.manualOnly)
    return hold('Automatic recovery paused')
  if (r.retryAt && !r.staff) return hold('Waiting for provider retry')
  if (!r.staff || c.waiting) return hold('Awaiting staff reply')
  if (r.sensitive || r.confirm) return hold('Staff confirmation required')
  if (r.pending) return hold('Unresolved · follow-up needed')
  if (r.checking) return hold('Assessing resolution')
  if (r.uncertain) return hold('Review required · resolution uncertain')
  const confirmed = r.closed && !r.idleOnly
  const due =
    (confirmed ? r.closed : r.activity) +
    (confirmed ? cfg.closure : cfg.idle) * minute +
    (r.extension || 0)
  return {
    due,
    label: confirmed
      ? 'Customer confirmed resolution'
      : 'After staff inactivity',
    minutes: Math.max(0, Math.ceil((due - now) / minute)),
  }
}
export function staffReply(c, cfg, at) {
  const r = c.recovery
  if (!r) return
  r.resolved = false
  r.staff = r.activity = at
  delete r.closed
  delete r.retryAt
  delete r.checking
  r.uncertain = false
  const text = c.chat.at(-1).text
  r.pending =
    pendingWork.test(text) ||
    /[?？]\s*$/.test(text) ||
    /^(ok(e|ay)?|baik|siap|halo|hi|noted|hello|hai)( kak)?[.! ]*$/i.test(
      text.trim(),
    )
  if (cfg.strict && risk.test(text)) r.confirm = true
}
export function customerTurn(c, cfg, route, result, text, named, global, at) {
  const r = c.recovery
  if (!r) return
  const state = status(c, cfg, global, at)
  if (
    (!result.human ||
      (!result.reason && !result.sensitive && !result.unavailable)) &&
    !result.stop &&
    !result.pause &&
    !needsProtection(text) &&
    (state.due ||
      (r.checking &&
        global &&
        cfg.enabled &&
        !r.lock &&
        !r.confirm &&
        !r.sensitive &&
        !r.pending &&
        !c.waiting))
  ) {
    if (
      !result.human &&
      state.due &&
      cfg.intent &&
      !r.idleOnly &&
      !r.extension &&
      (r.closed || r.resolved || at >= state.due) &&
      (named ||
        /\b(pesan lagi|beli lagi|reorder|order lagi|repeat order)\b/i.test(
          text,
        )) &&
      /\b(harga|price|pesan|beli|order|reorder|stok|stock|berapa|buy)\b/i.test(
        text,
      ) &&
      !/\b(tapi|belum|masalah|mana|but|still|why|kenapa)\b/i.test(text)
    )
      return 'resume'
    const normalized = text
      .toLowerCase()
      .replace(/[.,!🙏😊👍]+/gu, ' ')
      .trim()
      .replace(/\s+/g, ' ')
    if (
      normalized.length < 100 &&
      closing.test(normalized) &&
      /makasih|terima kasih|thanks|thank you|sudah|resolved|all clear|that helps|got it/.test(
        normalized,
      )
    ) {
      r.closed = r.activity = at
      return 'closed'
    }
  }
  delete r.closed
  delete r.retryAt
  delete r.checking
  r.resolved = false
  r.activity = at
  if (result.human || needsProtection(text)) {
    r.reason = route.reason || result.reason || r.reason
    begin(
      c,
      r.reason,
      { ...route, protectedReview: result.protectedReview },
      at,
    )
    if (cfg.strict && result.guardReview) r.confirm = true
  }
}
export function finish(
  c,
  automatic,
  reason,
  at = Date.now(),
  mode = 'Autopilot',
) {
  const r = c.recovery
  if (r) {
    ;(c.recoveries ??= []).push({ start: r.start, end: at, automatic, mode })
    if (!c.waiting?.count) delete c.waiting
    if (r.summary) c.staffContext = r.summary
    else delete c.staffContext
  }
  delete c.recovery
  c.mode = mode
  c.draft = c.reason = ''
  recordHandoff(c, reason, 'normal', 'Recovery', at)
}
export function alertDue(c, cfg, now) {
  const w = c.waiting
  if (!w?.event || !c.recovery || !w.count) return
  const elapsed = now - (w.assigned ?? w.since)
  if (elapsed >= cfg.escalate * minute && !w.supervised) return 'supervised'
  if (elapsed >= cfg.remind * minute && !w.reminded && !w.supervised)
    return 'reminded'
}
export function metrics(s, now = Date.now()) {
  let active = 0,
    overdue = 0,
    auto = 0,
    total = 0,
    elapsed = 0,
    again = 0,
    sales = 0
  for (const c of s.customers) {
    if (c.mode === 'Human') {
      active++
      if (
        c.waiting?.count &&
        now - (c.waiting.assigned ?? c.waiting.since) >=
          s.recoverySettings.escalate * minute
      )
        overdue++
    }
    const rows = c.recoveries || []
    for (const [i, r] of rows.entries()) {
      total++
      elapsed += r.end - r.start
      if (r.automatic) {
        auto++
        const next = rows[i + 1]?.start ?? c.recovery?.start ?? Infinity
        if (next - r.end <= 86400000) again++
      }
      const until = Math.min(
        rows[i + 1]?.start ?? c.recovery?.start ?? Infinity,
        r.end + 7 * 86400000,
      )
      if (
        s.orders.some(
          (o) =>
            o.customer === c.id &&
            o.at >= r.end &&
            o.at < until &&
            o.paid &&
            !o.cancelled &&
            !o.refunded,
        )
      )
        sales++
    }
  }
  return { active, overdue, auto, total, elapsed, again, sales }
}
