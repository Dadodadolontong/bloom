import { blocked, timeline, opportunities } from './automation.mjs'
export const day = 86400000
export function sachetCount(u) {
  if (u.quantity !== undefined) return u.quantity
  const n =
    u.sachets ?? Number(u.label?.match(/\b(\d+)\s*(?:sachets?|saset)\b/i)?.[1])
  return Number.isSafeInteger(n) && n > 0 ? n : null
}
export function sachetRate(u) {
  const count = sachetCount(u)
  if (!count || !priced(u)) return ''
  const rate = u.price / count
  return (
    (Number.isInteger(rate) ? '' : '≈ ') +
    money(Math.round(rate)) +
    '/' +
    (u.base || 'sachet')
  )
}
export const money = (n) =>
  Number.isFinite(n) ? 'Rp' + n.toLocaleString('id-ID') : 'Price unavailable'
export const priced = (unit) =>
  Number.isSafeInteger(unit?.price) && unit.price > 0
export function migrateUnits(s) {
  for (const p of s.products) {
    p.id ??= crypto.randomUUID()
    p.revision ??= 1
    if (p.units) {
      for (const u of p.units) {
        u.quantity ??= sachetCount(u)
        u.base ??= u.quantity ? 'sachet' : ''
        u.family ??= u.label.split('@')[0].trim()
        u.group ??= 'default'
      }
      continue
    }
    p.units = [
      {
        id: 'bottle',
        label: 'Bottle',
        price: p.price,
        stock: p.stock,
        days: p.days,
      },
    ]
    delete p.price
    delete p.stock
    delete p.days
  }
  for (const o of s.orders) {
    if (o.unitId) continue
    const p = s.products[o.p],
      u = p.units[0]
    Object.assign(o, {
      unitId: u.id,
      unitLabel: u.label,
      unitPrice: o.total / o.q,
      days: u.days,
      productName: p.name,
    })
  }
  for (const c of s.customers) {
    if (c.cart && !c.cart.unitId)
      c.cart.unitId = s.products[c.cart.p].units[0].id
  }
  return s
}
export const orderName = (o) => o.productName + ' · ' + o.unitLabel
export function sellingUnit(product, id) {
  return id
    ? product.units.find((u) => u.id === id)
    : product.units.length === 1
      ? product.units[0]
      : undefined
}
export function seed(demo) {
  const products = demo
    ? ['Vitamin C', 'Omega 3', 'Magnesium', 'Vitamin D3'].map((name, i) => ({
        name,
        price: [150000, 210000, 185000, 120000][i],
        stock: 100,
        days: 30,
        info: '30 capsules per bottle. Follow package instructions.',
      }))
    : []
  const s = {
    products,
    customers: [],
    orders: [],
    enabled: [false, false, false, false, false],
    seen: [],
    log: [],
    tone: 'Friendly, concise and helpful',
    demo,
  }
  migrateUnits(s)
  if (demo)
    'Rina Putri,Andi Wijaya,Sofia Tan,Dimas Putra,Maya Lestari,Budi Santoso,Nadia Sari,Fajar Adi,Lina Dewi,Arif Yusuf,Tara Lim,Rafi Ali'
      .split(',')
      .forEach((name, i) => {
        const c = customer(s, name, 'demo-' + i)
        c.consent = true
        c.chat.push({
          role: 'customer',
          text: 'How much is ' + products[i % 4].name + '?',
          at: Date.now() - day,
        })
        const histories = [
          [78, 34],
          [122, 58],
          [96, 29],
          [85, 26],
          [65, 24],
          [81, 17, 6],
          [70, 12, 2],
          [21],
          [9],
          [3],
          [],
          [],
        ]
        for (const age of histories[i]) {
          const o = order(s, c, i % 4, 1 + (i % 2))
          o.at = Date.now() - age * day
          pay(s, o, o.at)
          fulfill(o, o.at)
        }
      })
  return s
}
export function customer(s, name, phone) {
  if (!name.trim() || s.customers.some((c) => c.phone === phone))
    throw Error('Enter a name and unique number')
  const c = {
    name,
    phone,
    id: crypto.randomUUID(),
    mode: s.demo ? 'Copilot' : 'Autopilot',
    consent: false,
    chat: [],
    pause: 0,
  }
  s.customers.push(c)
  return c
}
export function order(s, c, p, q, unitId) {
  const product = s.products[p]
  const item = product && sellingUnit(product, unitId)
  if (!priced(item) || !Number.isInteger(q) || q < 1 || q > item.stock)
    throw Error('Check quantity and stock')
  if (!Number.isSafeInteger(item.price * q)) throw Error('Invalid total')
  item.stock -= q
  const o = {
    id: crypto.randomUUID(),
    customer: c.id,
    p,
    q,
    productName: product.name,
    unitId: item.id,
    unitLabel: item.label,
    unitPrice: item.price,
    days: item.days,
    total: item.price * q,
    at: Date.now(),
    sent: [],
  }
  if (s.demo) o.address = 'Demo Lane ' + (s.orders.length + 1) + ', Sample City'
  s.orders.unshift(o)
  return o
}
export function pay(s, o, time = Date.now()) {
  if (!o || o.cancelled) throw Error('Invalid order')
  if (!o.paid) o.paid = time
}
export function shipmentOptions(o) {
  if (!qualifies(o)) return []
  switch (o.shipment?.status) {
    case 'Replacement':
      return ['Packed']
    case undefined:
      return o.fulfilled ? [] : ['Packed']
    case 'Packed':
    case 'Retry':
      return ['Shipped']
    case 'Shipped':
      return ['Delivered', 'Failed', 'Returned']
    case 'Failed':
      return ['Retry', 'Returned']
    case 'Delivered':
      return ['Returned']
    default:
      return []
  }
}
export function simulateShipment(s, o, status, version, now = Date.now()) {
  if (!s.demo) throw Error('Demo only')
  if (
    !o ||
    version !== (o.shipment?.events.length ?? 0) ||
    !shipmentOptions(o).includes(status) ||
    now < (o.shipment?.events.at(-1).at ?? o.paid)
  )
    throw Error('Invalid or stale shipment update')
  const shipment = (o.shipment ??= { tracking: 'SIM-' + o.id, events: [] })
  shipment.events.push({ status, at: now })
  shipment.status = status
  if (status === 'Delivered') fulfill(o, now)
  return ['Failed', 'Returned'].includes(status)
}
export function fulfill(o, time = Date.now()) {
  if (!qualifies(o)) throw Error('Payment required')
  o.fulfilled ??= time
}
export const qualifies = (o) => Boolean(o.paid && !o.cancelled && !o.refunded)

export function purchaseProfile(s, c, now = Date.now()) {
  const orders = s.orders.filter(
    (o) => o.customer === c.id && !o.cancelled && !o.refunded,
  )
  const paid = orders.filter(qualifies).sort((a, b) => a.paid - b.paid)
  const count = paid.length
  const total = paid.reduce(
    (sum, o) => sum + o.total - (o.refundAmount || 0),
    0,
  )
  const frequency = new Map()
  for (const o of paid) frequency.set(o.p, (frequency.get(o.p) || 0) + 1)
  return {
    segment:
      count === 0
        ? 'New lead'
        : count === 1
          ? 'First-time buyer'
          : 'Repeat buyer',
    inactive:
      count > 0 && now - paid.at(-1).paid >= (s.inactiveDays ?? 90) * day,
    count,
    total,
    average: count ? Math.round(total / count) : 0,
    interval:
      count > 1 ? (paid.at(-1).paid - paid[0].paid) / day / (count - 1) : null,
    frequent: [...frequency].sort((a, b) => b[1] - a[1]),
    links: orders.filter(
      (o) => !o.paid && o.url && (!o.expiresAt || o.expiresAt > now),
    ),
  }
}

// Keep the estimate independent of staff changes to the contact date.
export function schedules(s, c, now = Date.now()) {
  const groups = new Map()
  for (const o of s.orders) {
    if (
      o.customer !== c.id ||
      o.cancelled ||
      o.refunded ||
      (!o.paid && o.expiresAt <= now)
    )
      continue
    if (!groups.has(o.p)) groups.set(o.p, [])
    groups.get(o.p).push(o)
  }
  return [...groups.values()]
    .map((list) => {
      const latest = list.reduce((a, b) => (b.at > a.at ? b : a))
      if (latest.skipCycle) return null
      list = list.filter((x) => !x.skipCycle)
      const shipped = list
        .filter((o) => o.paid && o.fulfilled)
        .sort(
          (a, b) =>
            a.fulfilled - b.fulfilled ||
            a.at - b.at ||
            list.indexOf(b) - list.indexOf(a),
        )
      let estimate = 0
      for (const item of shipped)
        estimate = Math.max(estimate, item.fulfilled) + item.days * item.q * day
      const pending = list.find((o) => o.paid && !o.fulfilled)
      const o =
        pending ||
        (!latest.paid && latest.at >= (shipped.at(-1)?.paid ?? 0)
          ? latest
          : shipped.at(-1))
      const date = o.fulfilled ? estimate : undefined
      const events = timeline(s, o, date)
      const contact = events.find(([k]) => k === 1)?.[1]
      const kind =
        events.findLast(
          ([k, at]) => at <= now && (k < 3 || s.enabled[k]),
        )?.[0] ?? -1
      const stock = Boolean(sellingUnit(s.products[o.p], o.unitId)?.stock)
      const shipmentHold = list.some(
        (item) =>
          item.shipment &&
          !['Delivered', 'Closed'].includes(item.shipment.status),
      )
      const ready =
        !shipmentHold &&
        stock &&
        kind >= 0 &&
        !o.sent.includes(kind) &&
        !blocked(s, c, now)
      return { o, date, contact, kind, ready, stock, shipmentHold }
    })
    .filter(Boolean)
    .sort((a, b) => (a.contact ?? Infinity) - (b.contact ?? Infinity))
}

export function due(s, c, now = Date.now()) {
  const rows = schedules(s, c, now)
  return rows.find((x) => x.date && x.date <= now) ?? rows[0] ?? {}
}

export function preview(s, c, now = Date.now(), policy = s.outreach) {
  return opportunities(s, c, schedules(s, c, now), now, policy)
}
export function reminderBatch(s, c, now = Date.now(), policy) {
  const eligible = preview(s, c, now, policy).filter((x) => x.ready)
  const refill = eligible.find((x) => x.kind !== 0 && x.kind !== 2)
  if (!refill) return eligible.slice(0, 1)
  return eligible.filter((x) => x.kind === refill.kind)
}
export function reminderText(s, batch) {
  const [{ o, kind }] = batch
  if (batch.length === 1) return reminder(s, o, kind)
  return (
    'Running low on ' +
    batch.map((x) => orderName(x.o)).join(', ') +
    '? Reply with the product you would like to reorder. Reply STOP to opt out.'
  )
}
export function setReminder(s, c, o, at, source, now = Date.now()) {
  if (!schedules(s, c, now).some((x) => x.o === o && x.date))
    throw Error('Schedule has changed')
  if (
    at !== null &&
    (!Number.isSafeInteger(at) ||
      at <= now ||
      at > 8640000000000000 ||
      !['Staff', 'Customer request'].includes(source))
  )
    throw Error('Choose a future reminder time')
  if (at === null) {
    if (o.previousAttempt && !o.sent.includes(1)) o.sent.push(1)
    delete o.previousAttempt
    delete o.remindAt
    delete o.remindSource
  } else {
    if (o.sent.includes(1)) o.previousAttempt = true
    o.remindAt = at
    o.remindSource = source
    o.sent = o.sent.filter((k) => k !== 1)
  }
}

export function reminder(s, o, k) {
  const name = orderName(o)
  return (
    [
      'How did your ' +
        name +
        ' order arrive? Is there anything we can help with?',
      'Running low on ' + name + '? Reply REORDER to review your next order.',
      'Still interested in ' + name + '? Your checkout link is ' + o.url,
      'Ready to reorder ' + name + '? Reply REORDER to review the details.',
      'One last check: would you like to reorder ' +
        name +
        '? Reply REORDER if interested.',
    ][k] + ' Reply STOP to opt out.'
  )
}
export async function reply(s, c, text) {
  const t = text.toLowerCase()
  if (
    /\b(stop|unsubscribe|berhenti)\b/.test(t) &&
    (!/\b(obat|dokter|medication|medicine)\b/.test(t) ||
      /^(stop|unsubscribe|berhenti)\b/.test(t.trim()))
  )
    return { stop: true, text: 'Reminders stopped.' }
  if (
    /doctor|dokter|medical|pregnan|obat|hamil|dose|dosage|dosis|pain|sakit|allerg|alergi|side effect|medication|disease|cure|child|nursing|symptom|safe|diabet|kidney|heart|blood|interact|breastfeed|\baman\b|efek samping|menyusui|anak|ginjal|jantung|darah|sembuh/.test(
      t,
    )
  )
    return {
      human: true,
      sensitive: true,
      protectedReview: true,
      reason:
        'Pertanyaan kesehatan atau keamanan penggunaan. Jangan memberi saran medis pribadi.',
      text: 'Please consult a qualified healthcare professional. Our team will follow up.',
    }
  if (
    /human|staff|agent|admin|complaint|refund|angry|kecewa|problem|damaged|komplain|rusak|manusia|keluhan/.test(
      t,
    )
  )
    return {
      human: true,
      sensitive: true,
      protectedReview:
        /complaint|refund|angry|kecewa|problem|damaged|komplain|rusak|keluhan/.test(
          t,
        ),
      reason:
        /complaint|refund|angry|kecewa|problem|damaged|komplain|rusak|keluhan/.test(
          t,
        )
          ? 'Keluhan pelanggan atau permintaan pengembalian. Periksa detail pesanan.'
          : 'Pelanggan meminta berbicara dengan staf.',
      text: 'I’ll pass this to our team.',
    }
  if (/\b(return|exchange|retur|tukar barang)\b/.test(t))
    return {
      human: true,
      sensitive: true,
      protectedReview: true,
      reason: 'Return or exchange request',
      text: 'Our team will review the return or exchange.',
    }
  if (
    /\b(track|tracking|resi|status pengiriman|paket|lacak|order status|delivery status|where is my order|sim-[a-z0-9-]+)\b/.test(
      t,
    ) &&
    (!/\bpaket\b/.test(t) ||
      /\b(lacak|dimana|di mana|resi|pengiriman|status|tracking)\b/.test(t))
  ) {
    if (s.demo === false)
      return {
        human: true,
        sensitive: true,
        reason: 'Check delivery status with staff',
        text: 'Our team will check the delivery status.',
      }
    const own = s.orders.filter((o) => o.customer === c.id && o.shipment)
    const ref = t.match(/\bsim-[a-z0-9-]+/)?.[0]
    const matches = ref
      ? own.filter((o) => o.shipment.tracking.toLowerCase() === ref)
      : own
    const indo = /resi|pengiriman|paket|lacak/.test(t)
    if (matches.length !== 1)
      return {
        fixed: true,
        clearCart: true,
        text: indo
          ? 'Mohon konfirmasi nomor resi paket Anda.'
          : 'Please confirm your tracking number.',
      }
    const ship = matches[0].shipment
    return {
      fixed: true,
      clearCart: true,
      text:
        (indo ? 'Resi ' : 'Tracking ') + ship.tracking + ' · ' + ship.status,
    }
  }
  if (/later|snooze|nanti/.test(t))
    return { pause: true, text: 'Reminders paused for 7 days.' }
  const needsReview = (g) =>
    g &&
    (g.review === 'yes' ||
      [g.topics, g.examples]
        .join(',')
        .toLowerCase()
        .split(/[,\n]/)
        .some((v) => v.trim() && t.includes(v.trim())))
  const review = (g) => ({
    guardReview: true,
    human: true,
    sensitive: true,
    text: '',
    reason: g.reason || 'Review required',
  })
  if (needsReview(s.policy?.guards)) return review(s.policy.guards)
  const resolved = resolveCatalog(s, c, text)
  const matches = resolved.named
  const candidates = matches.length ? matches : [resolved.product]
  for (const item of candidates) {
    const guard = s.policy?.productGuards?.[item?.id]
    if (needsReview(guard)) return review(guard)
  }
  if (
    /\b(ada produk apa|produk apa saja|what products|list products|katalog|catalog)\b/.test(
      t,
    ) &&
    !matches.length
  )
    return {
      fixed: true,
      text:
        s.products
          .filter((x) => x.units.some((u) => priced(u) && u.stock))
          .map((x) => x.name)
          .join(', ') +
        (/produk|katalog/.test(t)
          ? '. Mau tahu lebih lanjut tentang yang mana?'
          : '. Which interests you?'),
    }
  if (
    !matches.length &&
    /pesan lagi|reorder|beli lagi/.test(t) &&
    c.lastProduct == null &&
    new Set(
      (s.orders || [])
        .filter((o) => qualifies(o) && o.customer === c.id)
        .map((o) => o.p),
    ).size > 1
  )
    return {
      fixed: true,
      text: 'Which product and unit would you like to reorder?',
    }

  if (matches.length > 1)
    return {
      fixed: true,
      text:
        matches.map((p) => p.name + ' · ' + priceList(p)).join(' / ') +
        ' Which product would you prefer?',
    }
  const index = s.products.indexOf(matches[0])
  const previous = s.orders.find((o) => o.customer === c.id && qualifies(o))
  const p =
    index >= 0
      ? index
      : (c.choosing ?? c.cart?.p ?? c.lastProduct ?? previous?.p)
  const item = s.products[p]
  if (!resolved.product && needsReview(s.policy?.productGuards?.[item?.id]))
    return review(s.policy.productGuards[item.id])
  if (!item)
    return {
      text:
        'Which product interests you? ' +
        s.products.map((x) => x.name).join(', '),
    }
  if (
    resolved.product === item &&
    (resolved.invalid ||
      (/\b(berapa|how many)\s+ml\b/.test(t) &&
        !item.units.some((u) => u.base === 'ml' && sachetCount(u))))
  )
    return {
      sensitive: true,
      human: true,
      text: '',
      reason: 'Unverified size or base unit',
    }
  const confirming = /^(confirm|ya|yes|setuju)$/i.test(t.trim()) && c.cart
  const reordering = /\b(reorder|pesan lagi|beli lagi)\b/.test(t)
  const history = s.orders.filter(
    (o) => o.customer === c.id && o.p === p && qualifies(o),
  )
  const last = confirming ? c.cart : history[0]
  const choices = item.units
    .map((unit) => {
      const escaped = unit.label
        .toLowerCase()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const pattern =
        escaped === 'bottle' || escaped === 'botol'
          ? '(?:bottles?|botol)'
          : escaped + '(?:es|s)?'
      return {
        unit,
        match: t.match(
          new RegExp(
            '(?:^|\\s)(?:(\\d+)\\s*)?' + pattern + '(?=$|[\\s.,!?])',
            'u',
          ),
        ),
      }
    })
    .filter((x) => x.match)
  if (
    !choices.length &&
    resolved.product === item &&
    resolved.specific &&
    resolved.selected.length === 1
  )
    choices.push({ unit: resolved.selected[0], match: [t] })
  const exact = choices.filter((x) => x.match[0].trim() === t.trim())
  const selected =
    choices.length === 1 ? choices[0] : exact.length === 1 ? exact[0] : null
  if (reordering && !selected && new Set(history.map((o) => o.unitId)).size > 1)
    return {
      fixed: true,
      chooseUnit: true,
      p,
      text:
        item.name + ' · ' + priceList(item) + '. Pilih satuan / Choose a unit.',
    }
  if (
    /\b(expensive|mahal|kemahalan|cheapest|murah|hemat|best value)\b/.test(t)
  ) {
    const english = /expensive|cheapest|best value/.test(t)
    const options = item.units
      .filter((u) => u.stock > 0 && priced(u))
      .sort((a, b) => a.price - b.price)
    const cheap = options[0]
    if (!cheap)
      return { human: true, unavailable: true, text: 'No stock / Stok habis' }
    const current =
      selected?.unit ??
      options.find((u) => u.id === (c.cart?.unitId ?? last?.unitId))
    const describe = (u) =>
      u.label +
      ' · ' +
      money(u.price) +
      (sachetRate(u) ? ' (' + sachetRate(u) + ')' : '')
    const objection = /expensive|mahal/.test(t)
    const prefix = item.name + ' · '
    if (
      objection &&
      (!current ? options.length === 1 : current.price <= cheap.price)
    )
      return {
        fixed: true,
        clearCart: true,
        text:
          prefix +
          describe(cheap) +
          (english
            ? '. Would you like to wait? Reply LATER to pause reminders for 7 days.'
            : '. Mau menunggu dulu? Balas NANTI untuk menunda pengingat selama 7 hari.'),
      }
    const comparable = options.filter(
      (u) =>
        sachetCount(u) > 0 && u.base === cheap.base && u.group === cheap.group,
    )
    const best = comparable.sort(
      (a, b) => a.price / sachetCount(a) - b.price / sachetCount(b),
    )[0]
    let text =
      prefix +
      (english ? 'Lowest total: ' : 'Total terendah: ') +
      describe(cheap)
    if (best && comparable.includes(cheap) && comparable.length > 1) {
      const tied = comparable.filter(
        (u) => u.price * sachetCount(best) === best.price * sachetCount(u),
      )
      text +=
        (english ? '. Best unit price: ' : '. Paling hemat per unit: ') +
        tied.map(describe).join(' / ')
    } else if (/hemat|best value/.test(t))
      text += english
        ? '. No comparable unit prices.'
        : '. Harga per unit belum bisa dibandingkan.'
    return {
      fixed: true,
      clearCart: true,
      text:
        text +
        (english ? '. Reply BUY ' : '. Balas BELI ') +
        item.name +
        ' ' +
        cheap.label +
        (english ? ' to review.' : ' untuk cek total.'),
    }
  }
  if (
    index < 0 &&
    !confirming &&
    !reordering &&
    !choices.length &&
    !/\b(price|harga|buy|beli|order|pesan|checkout|info|mahal)\b/.test(t) &&
    item.units.length > 1
  )
    return { text: 'Which product interests you?' }
  const unit = sellingUnit(
    item,
    confirming
      ? c.cart.unitId
      : (selected?.unit.id ?? (reordering ? last?.unitId : undefined)),
  )
  if (!unit || (choices.length > 1 && !selected))
    return {
      text:
        item.name + ' · ' + priceList(item) + '. Pilih satuan / Choose a unit.',
      chooseUnit: true,
      p,
    }
  if (!unit.stock || !priced(unit))
    return {
      human: true,
      unavailable: true,
      reason: 'Harga atau stok kemasan tidak tersedia. Periksa katalog.',
      text:
        item.name + ' · ' + unit.label + ' is unavailable. Our team can help.',
    }
  const q = Number(
    selected?.match[1] ??
      ((reordering || confirming) && last?.unitId === unit.id ? last.q : 1),
  )
  if (q > unit.stock || q < 1)
    return {
      human: true,
      unavailable: true,
      reason:
        'Jumlah pesanan melebihi stok atau tidak valid. Konfirmasi jumlah dengan pelanggan.',
      text: 'Our team will check that quantity.',
    }
  if (confirming && c.cart.price === unit.price)
    return { checkout: true, p, q, unitId: unit.id }
  const summary =
    item.name +
    ' · ' +
    unit.label +
    ' × ' +
    q +
    ' · ' +
    money(unit.price * q) +
    (/\b(pesan|beli)\b/.test(t)
      ? '. Balas SETUJU untuk mendapatkan tautan pembayaran.'
      : '. Reply CONFIRM to get the checkout link.')
  if (
    confirming ||
    /\b(reorder|buy|checkout|order|pesan|beli)\b/.test(t) ||
    (selected &&
      (selected.match[1] || c.choosing === p) &&
      selected.match[0].trim() === t.trim())
  )
    return { cart: { p, q, price: unit.price, unitId: unit.id }, text: summary }
  const intent = /price|harga|expensive|mahal|cost/.test(t)
    ? 'price'
    : /hello|hi\b|halo|info|product/.test(t) || index >= 0
      ? 'info'
      : 'human'
  if (intent === 'human' || !['price', 'info'].includes(intent))
    return { human: true, text: 'I’ll ask our team to follow up.' }
  return {
    text:
      item.name +
      ' costs ' +
      money(unit.price) +
      ' per ' +
      unit.label +
      '. ' +
      (intent === 'price' || item.unified ? '' : item.info) +
      ' Reply BUY ' +
      item.name +
      ' 1 ' +
      unit.label +
      ' to review the total.',
  }
}
function priceList(product) {
  return (
    product.units
      .filter((u) => u.stock > 0 && priced(u))
      .map((u) => u.label + ' ' + money(u.price))
      .join(', ') || 'Out of stock'
  )
}

const normalize = (x) =>
  String(x || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function resolveCatalog(s, c, text) {
  const t = normalize(text)
  const includes = (x) =>
    normalize(x) && (' ' + t + ' ').includes(' ' + normalize(x) + ' ')
  const labels = (x) =>
    [
      x.name || x.label,
      ...(x.aliases || '').split(','),
      ...(x.units
        ? (s.policy?.facts || [])
            .filter(
              (f) =>
                f.productId === x.id &&
                f.type === 'Alias' &&
                f.status === 'approved',
            )
            .map((f) => f.value)
        : []),
    ]
      .map(normalize)
      .filter(Boolean)
  const named = s.products.filter((p) => labels(p).some(includes))
  const product =
    named.length === 1
      ? named[0]
      : named.length
        ? undefined
        : s.products[
            c.choosing ??
              c.cart?.p ??
              c.lastProduct ??
              (s.products.length === 1 ? 0 : -1)
          ]
  const units = product?.units || []
  const family = (u) => normalize(u.family || u.label.split('@')[0])
  const exact = units.filter((u) => labels(u).some(includes))
  const families = units.filter((u) => includes(family(u)))
  const bases = new Set(
    [
      ...units.map((u) => normalize(u.base)),
      'sachet',
      'pc',
      'pcs',
      'ml',
      'gram',
      'g',
      'tablet',
      'capsule',
      'kapsul',
      'liter',
      'kg',
    ].filter(Boolean),
  )
  const sizes = [...t.matchAll(/\b(\d+)\s*([a-z]+)\b/g)]
    .map(([, n, b]) => [
      +n,
      b === 'saset' ? 'sachet' : b === 'pcs' ? b : b.replace(/s$/, ''),
    ])
    .filter(([, b]) => bases.has(b))
  const size = Number(
    t.match(/\b(?:isi|yang|yg|pack)\s+(\d+)\b/)?.[1] ?? t.match(/^(\d+)$/)?.[1],
  )
  let selected = exact.length ? exact : families.length ? families : units
  const fits = (u, n, b) =>
    sachetCount(u) === n && (!b || normalize(u.base || 'sachet') === b)
  if (sizes.length)
    selected = selected.filter((u) => sizes.some(([n, b]) => fits(u, n, b)))
  else if (size) selected = selected.filter((u) => fits(u, size))
  const specific = !!(exact.length || families.length || size || sizes.length)
  const invalid =
    specific &&
    (!selected.length ||
      sizes.some(([n, b]) => !selected.some((u) => fits(u, n, b))))
  const tokens = product
    ? [
        ...labels(product),
        ...units.flatMap((u) => [...labels(u), family(u)]),
        ...bases,
      ]
        .filter(includes)
        .sort((a, b) => b.length - a.length)
    : []
  return { named, product, selected, specific, invalid, tokens }
}
