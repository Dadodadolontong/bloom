const day = 86400000

export function startPilot(s, b, now = Date.now()) {
  if (s.pilot) throw Error('A pilot has already been configured')
  const days = Number(b.windowDays),
    treatment = Number(b.treatment)
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365 ||
    !Number.isInteger(treatment) ||
    treatment < 1 ||
    treatment > 99
  )
    throw Error('Choose 1–365 days and 1–99 percent treatment')
  s.pilot = { days, treatment, started: now, members: {} }
}

export function closePilot(s, now = Date.now()) {
  if (!s.pilot || s.pilot.closed) throw Error('Enrollment is not open')
  s.pilot.closed = now
}

// Enrollment is prospective. Payment replays and later consent changes never reroll a buyer.
export function enroll(
  s,
  o,
  draw = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
) {
  const p = s.pilot
  if (
    !p ||
    p.closed ||
    !o.paid ||
    o.paid < p.started ||
    o.cancelled ||
    o.refunded ||
    p.members[o.customer]
  )
    return
  const c = s.customers.find((x) => x.id === o.customer)
  if (
    !c?.consent ||
    s.orders.some(
      (x) =>
        x.customer === c.id &&
        x.id !== o.id &&
        x.paid &&
        !x.cancelled &&
        !x.refunded,
    )
  )
    return
  p.members[c.id] = {
    arm: draw() * 100 < p.treatment ? 'Treatment' : 'Control',
    first: o.id,
    at: o.paid,
  }
}
export function isControl(s, c, now) {
  const p = s.pilot
  const member = p?.members[c.id]
  return (
    member?.arm === 'Control' && (!p.closed || now <= member.at + p.days * day)
  )
}
