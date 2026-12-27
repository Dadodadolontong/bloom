import { createHash, randomUUID } from 'node:crypto'
export const factTypes = [
  'Description',
  'Ingredients',
  'Taste',
  'Storage',
  'Preparation',
  'Registration',
  'Halal',
  'Approved claim',
  'Warning',
  'Packaging',
  'Shipping weight',
  'Internal note',
]
export function item(s, id) {
  const p = s.products.find((x) => x.id === id)
  if (!p) throw Error('Choose a saved product')
  return p
}
export function clean(value, max = 3000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw Error('Check the required text and length')
  return value.trim()
}
export function importPages(s, b) {
  const p = item(s, b.productId)
  const title = clean(b.title, 200)
  if (
    !Array.isArray(b.pages) ||
    !b.pages.length ||
    b.pages.length > 100 ||
    b.pages.some((t) => typeof t !== 'string') ||
    !b.pages.join('').trim() ||
    b.pages.join('').length > 300000
  )
    throw Error(
      'Use a searchable PDF with 1–100 pages and up to 300,000 characters',
    )
  const digest = createHash('sha256')
    .update(JSON.stringify(b.pages))
    .digest('hex')
  s.documents ??= []
  const existing = s.documents.find(
    (d) => d.productId === p.id && d.digest === digest,
  )
  if (existing) return { doc: existing.id }
  const doc = {
    id: randomUUID(),
    productId: p.id,
    title,
    digest,
    pages: b.pages,
    at: Date.now(),
  }
  s.documents.push(doc)
  return { doc: doc.id }
}
export function source(s, b) {
  const doc = s.documents?.find(
    (d) => d.id === b.doc && d.productId === b.productId,
  )
  const page = Number(b.page)
  if (!doc || !Number.isInteger(page) || page < 1 || page > doc.pages.length)
    throw Error('Choose a document and page for this product')
  return { doc: doc.id, page }
}
export function updateFact(s, b, user) {
  const p = item(s, b.productId)
  const facts = s.policyDraft.facts ?? []
  const old = facts.find((f) => f.id === b.factId && f.productId === p.id)
  if (b.factId && !old) throw Error('Unknown entry')
  if (old && Number(b.revision) !== old.revision)
    throw Error('Entry changed. Refresh before editing.')
  const type = b.type
  if (!factTypes.includes(type)) throw Error('Unknown knowledge type')
  const value = clean(b.value)
  const status = b.status
  if (!['pending', 'approved', 'blocked'].includes(status))
    throw Error('Check approval status')
  if (
    status === 'approved' &&
    (type === 'Internal note' ||
      /\b(?:rp|idr)\.?\s*\d|https?:\/\//i.test(value))
  )
    throw Error('Keep internal notes, links and prices out of approved answers')
  const unit = b.unit || ''
  if (unit && !p.units.some((u) => u.id === unit))
    throw Error('Unknown selling unit')
  if (type === 'Shipping weight' && (!unit || !/^[1-9]\d{0,6}$/.test(value)))
    throw Error('Choose a unit and enter whole grams')
  const record = {
    id: old?.id || randomUUID(),
    productId: p.id,
    ...source(s, b),
    type,
    value,
    unit,
    status,
    revision: (old?.revision || 0) + 1,
    by: user.name,
    at: Date.now(),
  }
  s.policyDraft.facts = [...facts.filter((f) => f !== old), record]
  s.factHistory ??= []
  s.factHistory.push(record)
  return { factId: record.id }
}
export function approvedText(state, p) {
  const facts = (state.policy?.facts || []).filter(
    (x) =>
      x.productId === p.id &&
      x.status === 'approved' &&
      !['Internal note', 'Shipping weight'].includes(x.type) &&
      (!x.unit || p.units.some((u) => u.id === x.unit)),
  )
  const description = facts.findLast((x) => x.type === 'Description' && !x.unit)
  return [
    description?.value ?? p.info ?? '',
    ...facts
      .filter((x) => x.type !== 'Description' || x.unit)
      .map(
        (x) =>
          x.type +
          (x.unit
            ? ' (' + p.units.find((u) => u.id === x.unit).label + ')'
            : '') +
          ' — ' +
          x.value,
      ),
  ].join('\n')
}
