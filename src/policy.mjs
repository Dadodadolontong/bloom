import { isDeepStrictEqual } from 'node:util'
import { resolveCatalog, priced } from './core.mjs'
export const defaults = {
  instructions: {
    identity: 'WhatsApp sales assistant',
    voice: 'Warm, helpful and conversational',
    address: 'Match the customer',
    length: '1-3 short sentences',
    priorities: 'Answer first, explain trade-offs without pressure',
    followUp: 'Ask one question only when useful',
    examples: '',
  },
}
export function fields(template, b) {
  return Object.fromEntries(
    Object.keys(template).map((k) => {
      const v = b[k] ?? template[k]
      if (typeof v !== 'string' || v.length > 3000 || /[{}]/.test(v))
        throw Error(
          'Invalid ' + k + ' (max 3000 characters, no template variables)',
        )
      return [k, v.trim()]
    }),
  )
}

defaults.guards = {
  topics: '',
  examples: '',
  reason: 'Restricted topic',
  review: 'no',
  media: 6,
  cooldown: 300,
  delay: 850,
}
export function guards(b) {
  const g = fields({ topics: '', examples: '', reason: 'Restricted topic' }, b)
  if (!['yes', 'no'].includes(b.review)) throw Error('Choose review mode')
  g.review = b.review
  for (const [k, min, max] of [
    ['media', 0, 20],
    ['cooldown', 0, 86400],
    ['delay', 500, 30000],
  ]) {
    const v = Number(b[k])
    if (!Number.isInteger(v) || v < min || v > max)
      throw Error(k + ' must be between ' + min + ' and ' + max)
    g[k] = v
  }
  return g
}
export function mediaPlan(answer, c, g, now = Date.now()) {
  let count = 0
  return (answer.messages ?? [answer]).map((m) => {
    if (!m.image) return m
    const repeat = c.chat.some(
      (x) =>
        x.role === 'agent' &&
        x.image === m.image &&
        now - x.at < g.cooldown * 1000,
    )
    return !repeat && count++ < g.media
      ? m
      : {
          ...m,
          image: undefined,
          blocked: repeat ? 'Photo cooldown' : 'Media limit',
        }
  })
}

defaults.rules = []
export function changeRule(s, b) {
  const rules = s.policyDraft.rules
  const i = rules.findIndex((r) => r.id === b.ruleId)
  if (b.ruleId && i < 0) throw Error('Playbook no longer exists')
  if (
    i >= 0 &&
    rules[i].scope !== b.scope &&
    [rules[i].scope, b.scope].some((id) => s.products.some((p) => p.id === id))
  )
    throw Error('Edit this playbook on its product')
  if (b.remove) {
    if (i >= 0) rules.splice(i, 1)
    return
  }
  const r = fields(
    {
      availability: 'any',
      intent: '',
      scope: '',
      phrases: '',
      effect: '',
      instructions: '',
      fallback: '',
      reason: '',
    },
    b,
  )
  if (
    !['any', 'single', 'multiple'].includes(r.availability) ||
    !r.intent ||
    ![
      'global',
      ...(s.policyDraft.brands || []).map((b) => 'brand/' + b.id),
      ...s.products.flatMap((p) => [p.id, 'category/' + p.category]),
    ].includes(r.scope) ||
    ![
      'respond',
      'review',
      'text only',
      'clarify',
      'no comparison',
      'budget',
      'guide',
    ].includes(r.effect) ||
    (r.effect === 'clarify' && !r.fallback)
  )
    throw Error('Check intent, scope, action and clarification')
  r.id = rules[i]?.id ?? crypto.randomUUID()
  if (i < 0) rules.push(r)
  else rules[i] = r
}
function compatible(x, r) {
  const actions = [x.effect, r.effect]
  return (
    actions.some((a) => ['guide', 'budget'].includes(a)) &&
    actions.some((a) => ['text only', 'no comparison'].includes(a))
  )
}
export function decision(s, c, text) {
  const t = text.toLowerCase()
  const { product: p } = resolveCatalog(s, c, text)
  const count = (p?.units || []).filter((u) => u.stock > 0 && priced(u)).length
  const brand = s.policy?.brands?.find((x) => x.products.includes(p?.id))
  const scopes = [
    'global',
    brand ? 'brand/' + brand.id : null,
    p?.category ? 'category/' + p.category : null,
    p?.id,
  ]
  const rules = (s.policy?.rules ?? [])
    .filter(
      (r) =>
        scopes.includes(r.scope) &&
        (!r.availability ||
          r.availability === 'any' ||
          (r.availability === 'single' ? count === 1 : count > 1)) &&
        (!r.phrases ||
          r.phrases
            .toLowerCase()
            .split(/[,\n]/)
            .some((x) => x.trim() && t.includes(x.trim()))),
    )
    .sort((a, b) => scopes.indexOf(a.scope) - scopes.indexOf(b.scope))
  const conflict = rules.some((r) =>
    rules.some(
      (x) =>
        x.scope === r.scope &&
        !compatible(x, r) &&
        (x.effect !== r.effect || x.fallback !== r.fallback),
    ),
  )
  const hold = rules.find((r) => r.effect === 'review')
  return {
    strategy: rules.findLast((r) => ['guide', 'budget'].includes(r.effect))
      ?.effect,
    modifiers: rules
      .filter((r) => ['text only', 'no comparison'].includes(r.effect))
      .flatMap((r) =>
        r.phrases
          .toLowerCase()
          .split(/[,\n]/)
          .map((x) => x.trim())
          .filter((x) => x && t.includes(x)),
      ),
    product: p?.id,
    intent: rules.at(-1)?.intent,
    reason: hold
      ? hold.reason || hold.intent
      : conflict
        ? 'Conflicting playbooks'
        : '',
    instructions: [
      brand && brand.name + ' — ' + brand.voice + ' ' + brand.sales,
      ...rules.map((r) => r.instructions),
    ].filter(Boolean),
    textOnly: rules.some((r) => r.effect === 'text only'),
    noComparison: rules.some((r) => r.effect === 'no comparison'),
    clarify: rules.findLast((r) => r.effect === 'clarify')?.fallback,
  }
}
export function applyRules(a, d) {
  if (a.human) return a
  if (d.textOnly)
    a = {
      ...a,
      image: undefined,
      messages: a.messages?.map((m) => ({ ...m, image: undefined })),
    }
  if (d.noComparison && a.messages) {
    const messages = a.messages.filter((m) => m.unitId)
    return { ...a, messages, text: messages.map((m) => m.text).join('\n') }
  }
  return a
}

export function snapshot(s) {
  s.versions ??= []
  s.versions.push({
    version: s.versions.length + 1,
    at: Date.now(),
    policy: structuredClone(s.policy),
  })
}
export function publish(s, version) {
  const next = version
    ? s.versions.find((v) => v.version === Number(version))?.policy
    : s.policyDraft
  if (!next) throw Error('Unknown revision')
  validatePolicy(s, next)
  s.policy = structuredClone(next)
  s.policyDraft = structuredClone(next)
  snapshot(s)
}

export function publishProductRules(s, id) {
  if (!id || !s.products.some((p) => p.id === id))
    throw Error('Product not found')
  const next = structuredClone(s.policy)
  const draft = s.policyDraft
  const guards = { ...next.productGuards }
  if (draft.productGuards?.[id])
    guards[id] = structuredClone(draft.productGuards[id])
  else delete guards[id]
  if (Object.keys(guards).length) next.productGuards = guards
  else delete next.productGuards

  for (const key of ['rules', 'escalations']) {
    const live = next[key] || []
    const saved = draft[key] || []
    const local = (r) => r.scope === id
    const own = saved.filter(local)
    if (isDeepStrictEqual(live.filter(local), own)) continue
    // Keep other scopes in live order, including rules deleted only in the draft.
    const others = live.filter((r) => !local(r))
    const merged = []
    let i = 0
    for (const rule of saved) {
      if (local(rule)) merged.push(structuredClone(rule))
      else if (others[i]?.id === rule.id) merged.push(others[i++])
    }
    next[key] = merged.concat(others.slice(i))
  }
  validatePolicy(s, next)
  // The settings screen compares serialized policies, including key order.
  s.policy = isDeepStrictEqual(next, draft) ? structuredClone(draft) : next
  snapshot(s)
}

function validatePolicy(s, next) {
  const targets = new Set([
    ...(next.brands || []).map((b) => 'brand/' + b.id),
    'global',
    ...s.products.flatMap((p) => [p.id, 'category/' + p.category]),
  ])
  if (
    Object.keys(next.productGuards || {}).some(
      (id) => !s.products.some((p) => p.id === id),
    )
  )
    throw Error('Missing product for guardrails')
  if (next.rules.some((r) => !targets.has(r.scope)))
    throw Error('A playbook refers to a missing product or category')
}

export function seedIndonesianDraft(s) {
  if (JSON.stringify(s.policyDraft) !== JSON.stringify(defaults))
    throw Error(
      'Draf sudah berisi pengaturan. Contoh tidak dimuat agar perubahan Anda tetap tersimpan.',
    )
  const policyDraft = structuredClone(defaults)
  policyDraft.instructions = fields(defaults.instructions, {
    identity:
      'Saya asisten virtual Bloom yang membantu pelanggan memilih produk, memahami pilihan kemasan, dan memesan kembali lewat WhatsApp.',
    voice:
      'Gunakan bahasa Indonesia sehari-hari yang hangat dan jelas. Ikuti bahasa pelanggan jika mereka beralih bahasa. Hindari gaya brosur dan jangan mengulang salam.',
    address:
      'Sapa dengan “Kak” seperlunya. Jika pelanggan menyebut panggilan yang disukai, gunakan panggilan itu.',
    length:
      'Utamakan 1–3 kalimat pendek. Jika pelanggan meminta perbandingan, tampilkan pilihan agar mudah dibaca.',
    priorities:
      'Jawab pertanyaan terakhir dulu. Gunakan informasi produk yang disetujui. Bedakan harga total terendah dan harga per satuan paling hemat. Jangan menjanjikan hasil atau mengarang promo.',
    followUp:
      'Jika pilihan belum jelas, ajukan satu pertanyaan singkat. Tunggu konfirmasi sebelum melanjutkan pesanan. Jangan mendesak pelanggan yang masih mempertimbangkan.',
    examples:
      'Pelanggan — Aku baru mau coba.\nAsisten — Mau mulai dari kemasan kecil dulu, Kak? Saya bisa bantu cek pilihan yang tersedia.\n\nPelanggan — Nanti aku pikir dulu.\nAsisten — Boleh, Kak. Kalau ada yang ingin dibandingkan lagi, tinggal kabari saya ya.',
  })
  policyDraft.guards = guards({
    ...defaults.guards,
    topics: 'salah kirim, paket hilang, pembayaran ganda',
    examples: 'Saya sudah transfer dua kali\nPesanan saya belum sampai',
    reason:
      'Tim layanan pelanggan perlu memeriksa pesanan atau pembayaran sebelum membalas.',
  })
  for (const [
    intent,
    phrases,
    effect,
    instructions = '',
    fallback = '',
    reason = '',
  ] of [
    [
      'Menjelaskan manfaat',
      'manfaatnya apa, apa manfaatnya, apa manfaat produk',
      'text only',
      'Sebutkan produk yang sedang dibahas. Jelaskan satu atau dua manfaat umum dari informasi yang disetujui, tanpa klaim medis atau ajakan membeli.',
    ],
    [
      'Menanggapi keberatan harga',
      'terlalu mahal, kemahalan, di luar anggaran, lebih murah',
      'budget',
      'Tanggapi dengan empati. Jika tersedia, tawarkan kemasan dengan harga total lebih rendah. Jangan menawarkan diskon yang belum disetujui.',
    ],
    [
      'Membantu memilih kemasan',
      'bingung pilih ukuran, bingung pilih kemasan',
      'guide',
      'Jika hanya ada satu pilihan, jelaskan kemasan yang tersedia tanpa meminta pelanggan memilih ukuran. Jika ada beberapa pilihan, ajukan satu pertanyaan tentang kebutuhan atau anggaran pelanggan.',
    ],
    [
      'Mengirim harga tanpa foto',
      'tanpa foto, tidak perlu gambar',
      'text only',
      'Sampaikan harga dan nama kemasan yang diminta tanpa mengirim gambar.',
    ],
    [
      'Menampilkan pilihan tanpa rekomendasi',
      'tanpa rekomendasi, jangan dibandingkan',
      'no comparison',
      'Tampilkan pilihan yang tersedia tanpa menyarankan satu pilihan terbaik.',
    ],
    [
      'Permintaan harga grosir',
      'harga reseller, harga grosir, mau jadi distributor',
      'review',
      '',
      '',
      'Tim penjualan perlu memeriksa syarat dan harga khusus sebelum memberi penawaran.',
    ],
  ])
    changeRule(
      { ...s, policyDraft },
      {
        intent,
        phrases,
        effect,
        instructions,
        fallback,
        reason,
        scope: 'global',
      },
    )
  s.policyDraft = policyDraft
}

export function saveProductGuards(s, b) {
  const id = b.productId
  if (!s.products.some((p) => p.id === id)) throw Error('Product not found')
  const draft = s.policyDraft
  const overrides = { ...draft.productGuards }
  if (b.remove !== 'on') {
    const g = guards({
      ...b,
      media: b.media || '20',
      cooldown: b.cooldown || '0',
      delay: b.delay || '500',
    })
    for (const key of ['media', 'cooldown', 'delay'])
      if (b[key] == null || b[key] === '') delete g[key]
    overrides[id] = g
  } else delete overrides[id]
  if (Object.keys(overrides).length) draft.productGuards = overrides
  else delete draft.productGuards
}
export function deliveryLimits(state, product) {
  const g = state.policy.guards,
    extra = state.policy.productGuards?.[product?.id]
  if (!extra) return g
  return {
    ...g,
    media: Math.min(g.media, extra.media ?? g.media),
    cooldown: Math.max(g.cooldown, extra.cooldown ?? g.cooldown),
    delay: Math.max(g.delay, extra.delay ?? g.delay),
  }
}
