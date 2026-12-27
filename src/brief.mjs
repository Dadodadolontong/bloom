import { approvedText } from './catalog.mjs'

export function changeBrief(s, b, user) {
  const p = s.products.find((x) => x.id === b.productId)
  if (!p) throw Error('Unknown product')
  const book = s.briefs?.[p.id] || { sequence: 0, history: [] }
  if (
    Number(b.sequence) !== book.sequence ||
    Number(b.revision) !== (p.revision || 0)
  )
    throw Error('Product changed. Refresh before editing.')
  const by = user.name,
    at = Date.now()
  const draft = book.draft
  if (b.action === 'saveBrief') {
    const info = approvedText(b.rich)
    if (!info || typeof b.notes !== 'string' || b.notes.length > 5000)
      throw Error('Enter a brief and up to 5000 characters of private notes')
    book.draft = { info, rich: b.rich, notes: b.notes, by, at }
  } else if (b.action === 'restoreBrief') {
    const prior = book.history[Number(b.version)]
    if (!prior) throw Error('Unknown version')
    book.draft = { ...prior, by, at }
  } else {
    if (!draft) throw Error('Save a draft first')
    const next = {
      ...p,
      info: draft.info,
      rich: draft.rich,
      unified: true,
      claims: '',
      faq: '',
      guidance: '',
      revision: (p.revision || 0) + 1,
    }
    if (b.action === 'previewBrief')
      return { ...s, products: s.products.map((x) => (x === p ? next : x)) }
    if (b.action !== 'publishBrief') throw Error('Invalid action')
    if (!book.history.length)
      book.history.push({
        info: p.info,
        rich: p.rich,
        by: 'Original catalog',
        at,
      })
    book.history.push({ ...draft, at, by, editor: draft.by })
    Object.assign(p, next)
    delete book.draft
  }
  book.sequence++
  ;(s.briefs ??= {})[p.id] = book
}
