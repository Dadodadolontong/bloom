import { enroll } from './pilot.mjs'
import { pay, sellingUnit, day, qualifies } from './core.mjs'
import { defaults } from './automation.mjs'

function audit(o, type, actor, reference, amount, at) {
  ;(o.audit ??= []).push({ type, actor, reference, amount, at })
}
function stock(s, o, quantity) {
  const unit = sellingUnit(s.products[o.p], o.unitId)
  if (!unit || unit.stock + quantity < 0)
    throw Error('Reconcile inventory before proceeding')
  unit.stock += quantity
}
export function reserve(s, o) {
  o.expiresAt = o.at + ((s.automation || defaults).expiry * day) / 24
}
export function closeCheckout(s, o, reason, actor, now = Date.now()) {
  if (!o || o.paid || o.cancelled) throw Error('Checkout is no longer pending')
  stock(s, o, o.q)
  o.cancelled = true
  o.closed = reason
  audit(o, reason, actor, '', o.total, now)
}
export function expire(s, now = Date.now()) {
  for (const o of s.orders) {
    if (o.paid || o.cancelled) continue
    if (!s.demo && !o.expiresAt) {
      o.legacyHold = true
      continue
    }
    if (!o.expiresAt) reserve(s, o)
    if (o.expiresAt <= now) closeCheckout(s, o, 'Expired', 'Scheduler', now)
  }
}
export function balance(o) {
  return o.refunded ? 0 : o.total - (o.refundAmount || 0)
}
export function reconcile(s, o, b, actor = 'Gateway', now = Date.now(), draw) {
  if (
    !o ||
    b.currency !== 'IDR' ||
    b.total !== o.total ||
    !['paid', 'refund'].includes(b.status)
  )
    throw Error('Invalid payment')
  const refund = b.status === 'refund'
  const ref = b.reference ?? (actor === 'Gateway' && !refund ? o.id : '')
  if (typeof ref !== 'string' || !ref.trim() || ref.length > 160)
    throw Error('Enter a transaction reference')
  const reference = ref.trim()
  const amount = refund ? b.amount : o.total
  const type = refund ? 'Refund' : 'Payment'
  if (
    s.orders.some(
      (other) =>
        other !== o &&
        other.audit?.some((x) => x.type === type && x.reference === reference),
    )
  )
    throw Error('Transaction already recorded on another order')
  const previous = o.audit?.find(
    (x) => x.type === type && x.reference === reference,
  )
  if (previous) {
    if (previous.amount !== amount) throw Error('Transaction amount mismatch')
    return
  }
  if (refund) {
    if (
      !qualifies(o) ||
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      amount > balance(o)
    )
      throw Error('Invalid refund amount')
    if (amount === balance(o)) {
      if (
        (!o.fulfilled &&
          (!o.shipment ||
            o.shipment.events.findLastIndex((x) => x.status === 'Shipped') <=
              o.shipment.events.findLastIndex(
                (x) => x.status === 'Replacement',
              ))) ||
        b.restock === true
      ) {
        stock(s, o, o.q)
        o.restocked = o.q
      }
      o.refunded = now
    } else if (b.restock) throw Error('Restock only on full refund')
    o.refundAmount = (o.refundAmount || 0) + amount
  } else {
    if (o.paid) return
    if (o.cancelled) {
      if (actor === 'Gateway') {
        if (!o.review) {
          o.review = reference
          audit(o, 'Late payment', actor, reference, amount, now)
        }
        return
      }
      if (o.review !== reference)
        throw Error('Verify the late payment reference')
      stock(s, o, -o.q)
      delete o.cancelled
      delete o.closed
      delete o.review
    }
    delete o.legacyHold
    pay(s, o, now)
    enroll(s, o, draw)
  }
  audit(o, type, actor, reference, amount, now)
  if (o.restocked) o.audit.at(-1).restocked = o.restocked
}

export function simulateCheckout(s, o, event, now = Date.now()) {
  if (!s.demo) throw Error('Demo only')
  if (event === 'pay' || event === 'mismatch') {
    return reconcile(
      s,
      o,
      {
        status: 'paid',
        currency: 'IDR',
        total: o.total + (event === 'mismatch' ? 1 : 0),
        reference: o.id,
      },
      'Gateway',
      now,
    )
  }
  if (o.cancelled || o.paid) throw Error('Checkout unavailable')
  if (event === 'decline') return audit(o, 'Declined', 'Demo', '', o.total, now)
  if (event === 'expire' || event === 'cancel')
    return closeCheckout(
      s,
      o,
      event === 'expire' ? 'Expired' : 'Cancelled',
      'Demo',
      now,
    )
  throw Error('Unknown simulation')
}
