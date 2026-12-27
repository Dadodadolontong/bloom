import { qualifies, sellingUnit } from './core.mjs'
import { balance, reconcile } from './payments.mjs'

function clean(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 240)
    throw Error('Enter 1–240 characters')
  return value.trim()
}
export function correctAddress(s, o, b, actor, at = Date.now()) {
  if (
    !s.demo ||
    !o ||
    o.cancelled ||
    o.refunded ||
    o.fulfilled ||
    o.shipment?.events.some((x) => x.status === 'Shipped') ||
    Number(b.version) !== (o.addressLog?.length ?? 0)
  )
    throw Error('Address is locked or changed')
  const address = clean(b.address)
  ;(o.addressLog ??= []).push({ actor, at, before: o.address, after: address })
  o.address = address
}
export function resolveReturn(s, o, b, actor, at = Date.now()) {
  const ship = o?.shipment
  if (
    !s.demo ||
    !o ||
    !qualifies(o) ||
    ship?.status !== 'Returned' ||
    Number(b.version) !== ship.events.length
  )
    throw Error('Return already resolved or changed')
  const reason = clean(b.reason)
  const { resolution } = b
  const restock = b.restock === 'on'
  const unit = sellingUnit(s.products[o.p], o.unitId)
  if (!unit) throw Error('Review inventory')
  const event = {
    at,
    actor,
    reason,
    resolution,
    tracking: ship.tracking,
    restocked: restock ? o.q : 0,
  }
  if (resolution === 'Refund') {
    reconcile(
      s,
      o,
      {
        status: 'refund',
        currency: 'IDR',
        total: o.total,
        amount: balance(o),
        reference: 'return-' + o.id + '-' + ship.events.length,
        restock,
      },
      actor,
      at,
    )
    ship.status = 'Refunded'
  } else if (resolution === 'Replace') {
    if (!restock && unit.stock < o.q)
      throw Error('Insufficient replacement stock')
    if (restock) unit.stock += o.q
    unit.stock -= o.q
    event.reserved = o.q
    ship.tracking = 'SIM-' + o.id + '-R' + ship.events.length
    ship.status = 'Replacement'
    o.originalDelivery ??= o.fulfilled
    delete o.fulfilled
    delete o.remindAt
    delete o.remindSource
    delete o.previousAttempt
    o.sent = []
  } else if (resolution === 'Close') {
    if (
      !['Skip', 'Resume'].includes(b.decision) ||
      (!o.fulfilled && b.decision === 'Resume')
    )
      throw Error('Choose a valid reminder decision')
    if (restock) {
      unit.stock += o.q
      o.restocked = o.q
    }
    event.decision = b.decision
    ship.status = 'Closed'
    o.skipCycle = b.decision === 'Skip'
  } else throw Error('Select a resolution')
  ship.events.push({ ...event, status: ship.status })
}
