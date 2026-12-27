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
  'FAQ',
  'Testimonial',
  'Alias',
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
  const curated = ['FAQ', 'Testimonial'].includes(type)
  const triggers = curated ? clean(b.triggers, 600) : ''
  const permission = type === 'Testimonial' && b.permission === 'on'
  if (
    type === 'Testimonial' &&
    status === 'approved' &&
    (!permission ||
      /sembuh|mengobati|penyakit|dokter|ustaz|ustad|obat|kanker|diabet|imun|khasiat|dijamin|cure|diagnos|doctor|\d/i.test(
        value,
      ))
  )
    throw Error(
      'Only reviewed anonymous sensory or convenience summaries with permission are allowed',
    )
  if (
    type === 'Alias' &&
    status === 'approved' &&
    s.products.some(
      (x) =>
        x.id !== p.id &&
        [
          x.name,
          ...(x.aliases || '').split(','),
          ...facts
            .filter(
              (f) =>
                f.productId === x.id &&
                f.type === 'Alias' &&
                f.status === 'approved',
            )
            .map((f) => f.value),
        ].some((t) => t.trim().toLowerCase() === value.toLowerCase()),
    )
  )
    throw Error('Ambiguous product alias')
  const record = {
    triggers,
    permission,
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
  if (p.unified) return p.info
  const facts = (state.policy?.facts || []).filter(
    (x) =>
      x.productId === p.id &&
      x.status === 'approved' &&
      ![
        'Internal note',
        'Shipping weight',
        'Testimonial',
        'FAQ',
        'Alias',
      ].includes(x.type) &&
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

export function saveBrand(s, b) {
  const brands = s.policyDraft.brands || []
  const name = clean(b.name, 80),
    voice = clean(b.voice),
    sales = clean(b.sales)
  if (/[{}]/.test(name + voice + sales))
    throw Error('No template variables in brand instructions')
  const products = [...new Set(b.members || [])]
  for (const id of products) item(s, id)
  if (b.brandId && !brands.some((x) => x.id === b.brandId))
    throw Error('Unknown brand')
  const others = brands.filter((x) => x.id !== b.brandId)
  if (
    others.some(
      (x) =>
        x.name.toLowerCase() === name.toLowerCase() ||
        x.products.some((id) => products.includes(id)),
    )
  )
    throw Error('Duplicate name or product already linked to a different brand')
  s.policyDraft.brands = [
    ...others,
    { id: b.brandId || randomUUID(), name, voice, sales, products },
  ]
}
export function curatedReply(s, match, text) {
  const { product, invalid, selected } = match
  if (!product || invalid || product.unified) return
  const q = text.toLowerCase()
  const entries = (s.policy?.facts || []).filter(
    (f) =>
      f.productId === product.id &&
      ['FAQ', 'Testimonial'].includes(f.type) &&
      (!f.unit || selected.some((u) => u.id === f.unit)) &&
      f.triggers
        .split(/[,\n]/)
        .some((t) => t.trim() && q.includes(t.trim().toLowerCase())),
  )
  if (!entries.length) return
  const approved = entries.filter((x) => x.status === 'approved')
  if (approved.length !== 1)
    return {
      human: true,
      sensitive: true,
      text: '',
      reason: 'Check missing or ambiguous reviewed answer',
    }
  const f = approved[0]
  return {
    fixed: true,
    text:
      f.value +
      (f.type === 'Testimonial'
        ? ' Pengalaman setiap orang bisa berbeda.'
        : ''),
    source: f.type,
    factId: f.id,
  }
}
