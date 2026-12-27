import { day, qualifies } from './core.mjs'
import { balance } from './payments.mjs'

const ratio = (n, d) => (d ? n / d : null)
const cohort = () => ({
  enrolled: 0,
  excluded: 0,
  waiting: 0,
  mature: 0,
  repeat: 0,
  revenue: 0,
  optOuts: 0,
  complaints: 0,
  unanswered: 0,
})
function measure(row, orders, c, start, end, now, first) {
  row.enrolled++
  if (!orders.length || orders[0].id !== first) {
    row.excluded++
    return
  }
  if (end > now) {
    row.waiting++
    return
  }
  row.mature++
  const repeats = orders.slice(1).filter((o) => o.paid <= end)
  if (repeats.length) row.repeat++
  row.revenue += repeats.reduce((sum, o) => sum + balance(o), 0)
  const inside = (at) => at >= start && at <= end
  if (c.consentHistory?.some((x) => !x.enabled && inside(x.at))) row.optOuts++
  if (c.chat.some((m) => m.complaint && inside(m.at))) row.complaints++
  if (inside(c.waiting?.assigned)) row.unanswered++
}
function finish(row) {
  return {
    ...row,
    rate: ratio(row.repeat, row.mature),
    perBuyer: ratio(row.revenue, row.mature),
  }
}
export function buyerFunnel(s, period = 30, now = Date.now()) {
  const since = now - period * day
  const within = (at) => at > since && at <= now
  const linked = new Map()
  for (const o of s.orders) {
    if (!o.url || !within(o.at)) continue
    if (!linked.has(o.customer)) linked.set(o.customer, [])
    linked.get(o.customer).push(o)
  }
  const totals = {
    links: linked.size,
    paid: 0,
    delivered: 0,
    reminded: 0,
    repeat: 0,
    attributed: 0,
    inbound: 0,
    holds: [],
  }
  const reasons = new Map()
  for (const x of s.suppressions || []) {
    if (!within(x.at) || !linked.has(x.customer)) continue
    if (!reasons.has(x.reason)) reasons.set(x.reason, new Set())
    reasons.get(x.reason).add(x.customer)
  }
  totals.holds = [...reasons].map(([reason, set]) => [reason, set.size])
  for (const c of s.customers) {
    const rows = linked.get(c.id)
    if (!rows) continue
    const paid = [
      ...new Map(
        rows
          .filter((o) => qualifies(o) && within(o.paid))
          .map((o) => [o.id, o]),
      ).values(),
    ].sort((a, b) => a.paid - b.paid)
    if (!paid.length) continue
    totals.paid++
    const delivered = paid.filter((o) => within(o.fulfilled))
    if (!delivered.length) continue
    totals.delivered++
    const reminders = c.chat.filter(
      (m) =>
        m.reminder &&
        within(m.at) &&
        ['Submitted', 'Simulated'].includes(m.status) &&
        delivered.some((o) => o.fulfilled <= m.at && m.products?.includes(o.p)),
    )
    if (reminders.length) totals.reminded++
    const repeat = paid.find((o) =>
      delivered.some((first) => first.id !== o.id && first.fulfilled < o.paid),
    )
    if (!repeat) continue
    totals.repeat++
    if (
      reminders.some(
        (m) =>
          m.products.includes(repeat.p) &&
          m.at < repeat.paid &&
          repeat.paid <= m.at + 7 * day,
      )
    )
      totals.attributed++
    else totals.inbound++
  }
  return totals
}
export function analytics(s, period = 30, now = Date.now()) {
  const p = s.pilot,
    days = p?.days ?? 60
  const groups = { Treatment: cohort(), Control: cohort() },
    overall = cohort()
  const since = now - period * day
  const inPeriod = (at) => at > since && at <= now
  const seen = new Set(),
    byCustomer = new Map()
  const links = new Set(
    s.orders.filter((o) => o.url && inPeriod(o.at)).map((o) => o.id),
  )
  for (const o of s.orders
    .filter(qualifies)
    .sort((a, b) => a.paid - b.paid || a.at - b.at)) {
    if (o.paid > now || seen.has(o.id)) continue
    seen.add(o.id)
    if (!byCustomer.has(o.customer)) byCustomer.set(o.customer, [])
    byCustomer.get(o.customer).push(o)
  }
  let repeatRevenue = 0,
    interval = 0,
    repeatCount = 0,
    spend = 0,
    paid = 0,
    recipients = 0,
    optOuts = 0,
    complaints = 0,
    converted = 0,
    attempts = 0,
    unanswered = 0
  for (const c of s.customers) {
    const list = byCustomer.get(c.id) || []
    const first = list[0]
    if (first)
      measure(
        overall,
        list,
        c,
        first.paid,
        first.paid + days * day,
        now,
        first.id,
      )
    const member = p?.members[c.id]
    if (member)
      measure(
        groups[member.arm],
        list,
        c,
        member.at,
        member.at + days * day,
        now,
        member.first,
      )
    list.forEach((o, i) => {
      if (!inPeriod(o.paid)) return
      spend += balance(o)
      paid++
      if (i) {
        repeatRevenue += balance(o)
        interval += (o.paid - list[i - 1].paid) / day
        repeatCount++
      }
    })
    const reminders = c.chat.filter(
      (m) =>
        m.reminder &&
        ['Submitted', 'Simulated'].includes(m.status) &&
        m.at <= now,
    )
    const recent = reminders.filter((m) => inPeriod(m.at))
    if (recent.length) {
      recipients++
      if (
        c.consentHistory?.some(
          (e) =>
            !e.enabled && inPeriod(e.at) && recent.some((m) => m.at <= e.at),
        )
      )
        optOuts++
    }
    if (c.chat.some((m) => m.complaint && inPeriod(m.at))) complaints++
    if (c.waiting?.assigned) unanswered++
    // Attribute an order at most once, to its latest matching reminder.
    const matched = new Set()
    for (const o of list) {
      const m = reminders.findLast(
        (m) =>
          m.products?.includes(o.p) &&
          m.at < o.paid &&
          o.paid <= m.at + 7 * day,
      )
      if (m) matched.add(m)
    }
    for (const m of reminders) {
      if (!m.products?.length || !inPeriod(m.at + 7 * day)) continue
      attempts++
      if (matched.has(m)) converted++
    }
  }
  const treatment = finish(groups.Treatment),
    control = finish(groups.Control)
  const comparable = treatment.mature > 0 && control.mature > 0
  return {
    days,
    funnel: buyerFunnel(s, period, now),
    overall: finish(overall),
    treatment,
    control,
    lift: comparable ? treatment.rate - control.rate : null,
    incremental: comparable ? treatment.perBuyer - control.perBuyer : null,
    average: ratio(spend, paid),
    repeatRevenue,
    averageDays: ratio(interval, repeatCount),
    checkouts: links.size,
    completed: [...links].filter((id) => seen.has(id)).length,
    attempts,
    converted,
    recipients,
    optOuts,
    complaints,
    unanswered,
  }
}
