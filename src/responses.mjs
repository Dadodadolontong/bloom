export function receive(c, at = Date.now()) {
  c.waiting ??= { since: at, count: 0 }
  c.waiting.count++
  c.waiting.latest = at
}
export function escalate(c, kind, at = Date.now()) {
  const w = (c.waiting ??= { since: at, count: 0 })
  w.assigned ??= at
  w.event = crypto.randomUUID()
  w.kind = kind
  w.alertAt = at
  w.notifications = []
  return w
}
export function complete(c, m, at = Date.now()) {
  const w = c.waiting
  if (!w || m.reminder || m.status === 'Unconfirmed') return
  if (w.count)
    m.response = {
      since: w.since,
      assigned: w.assigned,
      ...(w.reason ? { reason: w.reason } : {}),
      ...(w.priority ? { priority: w.priority } : {}),
      at,
      count: w.count,
      elapsed: Math.max(0, at - w.since),
      handling: Math.max(
        0,
        at - (m.role === 'staff' ? (w.assigned ?? w.since) : w.since),
      ),
    }
  delete c.waiting
}
export function queueFor(s) {
  return s.customers
    .filter((c) => c.waiting?.event)
    .map((c) => ({ id: c.id, name: c.name, ...c.waiting }))
    .sort((a, b) => a.assigned - b.assigned)
}
