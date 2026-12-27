import { isControl } from './pilot.mjs'
const day = 86400000
export const defaults = {
  timing: [3, 7, 24, 0, 7],
  quietStart: 21,
  quietEnd: 7,
  daily: 1,
  weekly: 3,
  expiry: 48,
}
export const stages = [
  ['Satisfaction check', 'days after fulfillment'],
  ['Reorder reminder', 'days before depletion'],
  ['Unpaid checkout recovery', 'hours after checkout'],
  ['Reorder due', 'days after depletion'],
  ['Final follow-up', 'days after depletion'],
]
export function settings(b) {
  const number = (value, min, max) => {
    if (
      !/^\d+$/.test(String(value)) ||
      Number(value) < min ||
      Number(value) > max
    )
      throw Error('Check timing and limits')
    return Number(value)
  }
  const timing = stages.map((_, i) =>
    number(b['stage' + i], i === 3 ? 0 : 1, i === 2 ? 719 : 365),
  )
  const config = {
    timing,
    quietStart: number(b.quietStart, 0, 23),
    quietEnd: number(b.quietEnd, 0, 23),
    daily: number(b.daily, 1, 10),
    weekly: number(b.weekly, 1, 70),
    expiry: number(b.expiry, 2, 720),
  }
  if (
    config.weekly < config.daily ||
    timing[2] >= config.expiry ||
    timing[3] >= timing[4]
  )
    throw Error(
      'Weekly cap must cover daily cap, recovery must precede expiry and final follow-up must follow the due stage',
    )
  return config
}
export function timeline(s, o, date) {
  const t = (s.automation || defaults).timing
  if (!o.paid)
    return o.url && !o.legacyHold ? [[2, o.at + (t[2] * day) / 24]] : []
  if (!date) return []
  if (o.remindAt) return [[1, o.remindAt]]
  const contact = date - t[1] * day
  return [
    [0, o.fulfilled + t[0] * day],
    [1, Math.max(contact, o.fulfilled)],
    [3, date + t[3] * day],
    [4, date + t[4] * day],
  ].filter(([k, at]) => k !== 0 || at < contact)
}
export function blocked(s, c, now) {
  const cfg = s.automation || defaults
  if (s.globalAutopilot === false) return 'Global pause'
  if (isControl(s, c, now)) return 'Control group'
  if (!c.consent) return 'No consent'
  if (c.mode !== 'Autopilot' || c.waiting) return 'Staff control'
  if (c.pause > now) return 'Snoozed'
  if (s.automation) {
    const hour = (new Date(now).getUTCHours() + 7) % 24
    const { quietStart: a, quietEnd: b } = cfg
    if (a !== b && (a < b ? hour >= a && hour < b : hour >= a || hour < b))
      return 'Quiet hours'
  }
  const attempts = c.chat
    .filter((m) => m.reminder && m.at > now - 7 * day)
    .map((m) => m.at)
  if (
    c.last > now - 7 * day &&
    !attempts.some((at) => Math.abs(at - c.last) < 1000)
  )
    attempts.push(c.last)
  if (attempts.filter((at) => at > now - day).length >= cfg.daily)
    return 'Daily limit'
  if (attempts.length >= cfg.weekly) return 'Weekly limit'
  if (c.last && now - c.last < 60000) return 'Recently contacted'
  return ''
}
export function channel(c, kind, policy, now) {
  if (!policy || policy.demo) return 'Simulation'
  if (!policy.allowed) return 'Outreach disabled'
  const inbound = c.sessionAt
  if (inbound && inbound <= now && now - inbound < day) return 'Session'
  return policy.templates[kind] ? 'Template' : 'Template required'
}
export function opportunities(s, c, rows, now, policy) {
  const result = []
  for (const { o, date, stock, shipmentHold } of rows) {
    const events = timeline(s, o, date).filter(
      ([k, at]) => s.enabled[k] && (o.paid || !o.expiresAt || at < o.expiresAt),
    )
    const current = events.findLast(([, at]) => at <= now)
    for (const event of events) {
      const [kind, at] = event
      if (
        (kind === 0 &&
          now >= date - (s.automation || defaults).timing[1] * day) ||
        o.sent.includes(kind) ||
        (at <= now && event !== current) ||
        (!o.remindAt &&
          o.sent.some(
            (k) => [0, 1, 3, 4].indexOf(k) > [0, 1, 3, 4].indexOf(kind),
          ))
      )
        continue
      const route = channel(c, kind, policy, now)
      const reason =
        (shipmentHold ? 'Shipment pending' : '') ||
        blocked(s, c, now) ||
        (!stock ? 'Out of stock' : '') ||
        (!['Template', 'Session', 'Simulation'].includes(route) ? route : '')
      result.push({
        o,
        date,
        kind,
        at,
        route,
        reason,
        ready: !reason && at <= now,
      })
    }
  }
  return result.sort((a, b) => a.at - b.at)
}
