import { randomUUID } from 'node:crypto'
import { sachetCount } from './core.mjs'

// Older tabs read these fields before selling units were introduced.
export function legacyProduct(product) {
  const first = product.units[0]
  return {
    ...product,
    price: first?.price ?? 'Unavailable',
    stock: first?.stock ?? 0,
    days: first?.days ?? '—',
  }
}

export function approvedText(html) {
  if (
    typeof html !== 'string' ||
    html.length > 60000 ||
    html
      .replace(/<\/?(?:div|p|br|strong|em|b|i|u|ul|ol|li|h3)>/gi, '')
      .includes('<')
  )
    throw Error('Use only the available formatting tools')
  return html
    .replace(/<br>|<\/(?:div|p|li|h3)>/gi, '\n')
    .replace(/<li>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .trim()
}

export function saveProduct(s, b, db) {
  const index = b.index ?? s.products.length
  const previous = s.products[index]
  if (previous && !b.units)
    throw Error(
      'Reload Bloom before editing this product. Selling units have changed.',
    )
  if (!Number.isInteger(index) || index < 0 || index > s.products.length)
    throw Error('Unknown product')
  const name = b.name.trim()
  const info = previous
    ? previous.info
    : b.rich !== undefined
      ? approvedText(b.rich)
      : b.info?.trim()
  if (!name || !info) throw Error('Enter a name and approved information')
  const rows = b.units ?? [{ ...b, label: 'Bottle', id: 'bottle' }]
  if (!Array.isArray(rows) || !rows.length || rows.length > 50)
    throw Error('Use 1 to 50 selling units')
  const labels = new Set(),
    ids = new Set(),
    uploads = []
  const units = rows.map((row) => {
    const old = previous?.units.find((u) => u.id === row.id)
    if (row.id && !old && !(row.id === 'bottle' && !b.units))
      throw Error('Selling unit has changed. Reopen the product.')
    const id = old?.id ?? (b.units ? randomUUID() : 'bottle')
    const label = row.label.trim()
    const { price, stock, days } = row
    if (
      !label ||
      label.length > 60 ||
      labels.has(label.toLowerCase()) ||
      ids.has(id)
    )
      throw Error('Give each selling unit a unique name')
    labels.add(label.toLowerCase())
    ids.add(id)
    if (
      ![price, stock, days].every(Number.isSafeInteger) ||
      price < 1 ||
      stock < 0 ||
      days < 1 ||
      days > 36500
    )
      throw Error('Enter whole prices, stock and days for each unit')
    let image = old?.image
    if (row.image === null) image = undefined
    else if (row.image && row.image !== image) {
      if (!row.image.startsWith('data:image/jpeg;base64,'))
        throw Error('Invalid unit image')
      const data = Buffer.from(row.image.split(',')[1], 'base64')
      if (
        data.length > 900000 ||
        data.length < 10 ||
        data.readUIntBE(0, 3) !== 0xffd8ff ||
        data.readUInt16BE(data.length - 2) !== 0xffd9
      )
        throw Error('Invalid or oversized JPEG')
      image = randomUUID()
      uploads.push([image, data])
    }
    const fromLabel = sachetCount({ label })
    const sachets = row.sachets ?? row.quantity ?? fromLabel
    if (
      sachets !== null &&
      (!Number.isSafeInteger(sachets) ||
        sachets < 1 ||
        (fromLabel && fromLabel !== sachets))
    )
      throw Error('Enter a positive sachet count matching the unit label.')
    if (
      sachets &&
      !fromLabel &&
      !row.base?.trim() &&
      row.quantity !== undefined
    )
      throw Error('Specify the base unit')
    const base = row.base?.trim() || (sachets ? 'sachet' : '')
    if (base && !sachets)
      throw Error('Enter contents quantity for this base unit')
    return {
      id,
      label,
      price,
      stock,
      days,
      image,
      quantity: sachets,
      base,
      group: row.group?.trim() || 'default',
      family: row.family?.trim() || label.split('@')[0].trim(),
      aliases: row.aliases?.trim() || '',
    }
  })
  for (const o of s.orders) {
    if (o.p === index && !o.cancelled && !o.paid && !ids.has(o.unitId))
      throw Error(
        'A pending checkout uses this unit. Set stock to zero instead.',
      )
  }
  const names = new Set()
  for (const u of units)
    for (const alias of [u.label, ...u.aliases.split(',')]) {
      const key = alias.trim().toLowerCase()
      if (key && names.has(key)) throw Error('Duplicate unit name or alias')
      names.add(key)
    }
  const product = {
    id: previous?.id ?? randomUUID(),
    revision: (previous?.revision ?? 0) + 1,
    name,
    info,
    rich: previous ? previous.rich : b.rich,
    ...(previous?.unified ? { unified: true } : {}),
    units,
  }
  for (const key of [
    'category',
    'aliases',
    'claims',
    'restrictions',
    'faq',
    'guidance',
  ])
    product[key] = b[key]?.trim() ?? previous?.[key] ?? ''
  if (previous?.unified) product.claims = product.faq = product.guidance = ''
  for (const [key, data] of uploads)
    db.prepare('INSERT INTO unit_images VALUES(?,?)').run(key, data)
  s.products[index] = product
  for (const c of s.customers) {
    if (c.cart?.p === index) delete c.cart
  }
  return product
}
