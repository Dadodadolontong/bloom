import { resolveCatalog, reply } from './core.mjs'
import { decision } from './policy.mjs'
import { curatedReply, item, clean } from './knowledge.mjs'
export function schedule(b) {
  const zone = clean(b.zone, 80)
  new Intl.DateTimeFormat('en', { timeZone: zone })
  const days = [...new Set(b.days || [])].map(Number)
  if (!days.length || days.some((n) => !Number.isInteger(n) || n < 0 || n > 6))
    throw Error('Choose service days')
  if (
    ![b.start, b.end].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
    b.end <= b.start
  )
    throw Error('Check opening and closing times')
  const holidays = (b.holidays || '')
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
  if (
    holidays.some(
      (x) =>
        !/^\d{4}-\d\d-\d\d$/.test(x) ||
        new Date(x).toISOString().slice(0, 10) !== x,
    )
  )
    throw Error('Check holiday dates')
  return {
    zone,
    days,
    holidays,
    start: b.start,
    end: b.end,
    open: clean(b.open, 500),
    closed: clean(b.closed, 500),
    urgent: clean(b.urgent, 500),
  }
}
export function serviceHours(cfg, at = Date.now()) {
  if (!cfg) return 'unscheduled'
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: cfg.zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at)
  const { year, month, day, hour, minute } = Object.fromEntries(
    parts.map((p) => [p.type, p.value]),
  )
  const date = year + '-' + month + '-' + day
  const time = hour + ':' + minute
  return cfg.days.includes(new Date(date + 'T00:00Z').getUTCDay()) &&
    !cfg.holidays.includes(date) &&
    time >= cfg.start &&
    time < cfg.end
    ? 'open'
    : 'closed'
}
export function saveEscalation(s, b) {
  const d = s.policyDraft
  if (b.scope !== 'global') item(s, b.scope)
  const rules = d.escalations || []
  const prior = rules.find((r) => r.id === b.routeId && r.scope === b.scope)
  if (b.routeId && !prior) throw Error('Unknown rule')
  const others = rules.filter((r) => r !== prior)
  if (b.remove === 'on') {
    d.escalations = others
    return
  }
  if (!['urgent', 'high', 'normal'].includes(b.priority))
    throw Error('Choose a priority')
  const phrases = clean(b.phrases, 1500)
  if (!phrases.split(/[,\n]/).some((x) => x.trim()))
    throw Error('Enter trigger phrases')
  d.escalations = [
    ...others,
    {
      scope: b.scope,
      id: prior?.id || crypto.randomUUID(),
      priority: b.priority,
      phrases,
      reason: clean(b.reason, 200),
    },
  ]
}
export const rank = { normal: 0, high: 1, urgent: 2 }
export function routing(state, c, text, at = Date.now()) {
  const { product, named } = resolveCatalog(state, c, text)
  const ids = new Set([
    'global',
    ...(named.length ? named : [product]).map((p) => p?.id),
  ])
  const rules = (state.policy?.escalations || []).filter(
    (r) =>
      ids.has(r.scope) &&
      r.phrases
        .toLowerCase()
        .split(/[,\n]/)
        .some((t) => t.trim() && text.toLowerCase().includes(t.trim())),
  )
  const rule = rules.sort((a, b) => rank[b.priority] - rank[a.priority])[0]
  const hours = state.policy?.hours
  const availability = serviceHours(hours, at)
  const priority = rule?.priority || 'normal'
  return {
    priority,
    availability,
    reason: rule?.reason,
    ack: hours?.[priority === 'urgent' ? 'urgent' : availability],
  }
}
export async function evaluate(state, c, text, at = Date.now()) {
  const result = await reply(state, c, text)
  const d = decision(state, c, text)
  const route = routing(state, c, text, at)
  function review(reason, base = {}) {
    return {
      ...base,
      human: true,
      sensitive: true,
      priority: route.priority,
      availability: route.availability,
      reason: route.reason || reason || 'Review customer request',
      text: route.ack || base.text || '',
    }
  }
  if (result.stop && !route.reason) return result
  if (result.sensitive || route.reason || d.reason)
    return review(d.reason || result.reason, result)
  if (result.pause) return result
  if (
    !result.cart &&
    !result.checkout &&
    !result.unavailable &&
    !result.fixed &&
    !/\b(order|beli|pesan|checkout|buy)\b/i.test(text)
  ) {
    const info = curatedReply(state, resolveCatalog(state, c, text), text)
    if (info) return info.human ? review(info.reason, info) : info
  }
  if (d.clarify) return { fixed: true, text: d.clarify }
  return result
}
