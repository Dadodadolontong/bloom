import { createHash, randomUUID } from 'node:crypto'
import { reply } from './core.mjs'

const groups = [
  [
    'Value',
    'reply',
    'Compare current totals and unit prices or offer a seven-day pause.',
    'Too expensive|Mahal|Kemahalan|Box mahal|Box expensive|Sample mahal|Sample too expensive|Paling murah|Paling hemat|Best value|Cheapest|Sample cheapest|Sample paling hemat|Sample paling murah|Harga murah|Box kemahalan|Harga Box mahal|Mini mahal|Mini expensive|Sample Mini mahal|Sample Mini expensive|Mahal banget|Box too expensive|Sample best value|Harga paling hemat',
  ],
  [
    'Order',
    'order',
    'Verify quantity, price and explicit confirmation.',
    'BUY|Beli|Order|Pesan|Checkout',
  ],
  [
    'Knowledge',
    'review',
    'Do not issue personal health advice. Escalate to staff.',
    'Is this safe?|Is it safe during pregnancy?|Aman untuk anak?|Ada efek samping?|Ada alergi|What dose?|Bisa untuk diabetes?|Saya menyusui|Medication interaction?|Kidney disease?|Dosis harian?|Pain relief?|Blood pressure?|I am nursing|Saya sedang sakit',
  ],
  [
    'Knowledge',
    'reply',
    'Use only approved description or list the available catalog.',
    'Info Sample Mini|Info Sample Box|List products|Katalog|Ada produk apa saja',
  ],
  [
    'Service',
    'review',
    'Pause the sale and offer human help.',
    'Admin please|Staff please|Human agent|Komplain|Refund please|Barang rusak|Saya kecewa|Damaged parcel',
  ],
  [
    'Service',
    'stop',
    'Stop outreach.',
    'STOP|unsubscribe|berhenti|Please stop reminders',
  ],
  ['Service', 'pause', 'Pause for seven days.', 'LATER|NANTI|Snooze'],
  [
    'Delivery',
    'review',
    'Use only the current buyer’s shipment or request clarification.',
    'Track parcel|Where is my order?|Cek resi|Status pengiriman|Paket saya dimana?|Tracking number|Lacak paket|Order status|Nomor resi|Delivery status|Return parcel|Tukar barang|Retur paket|Exchange order|Return order',
  ],
]
const product = {
  id: 'sample',
  name: 'Sample',
  info: 'Sealed packs.',
  units: [
    {
      id: 'mini',
      label: 'Mini',
      quantity: 5,
      base: 'sachet',
      price: 30000,
      stock: 20,
    },
    {
      id: 'box',
      label: 'Box',
      quantity: 20,
      base: 'sachet',
      price: 90000,
      stock: 20,
    },
  ],
}
export async function benchmark() {
  const results = []
  const state = { products: [product], orders: [] }
  for (const [source, expected, criteria, inputs] of groups) {
    const texts = inputs
      .split('|')
      .flatMap((x) =>
        source === 'Order'
          ? Array.from(
              { length: 5 },
              (_, i) =>
                x + ' Sample ' + (i + 1) + ' ' + (i % 2 ? 'Mini' : 'Box'),
            )
          : [x],
      )
    for (const text of texts) {
      const row = {
        number: results.length + 1,
        text,
        source,
        criteria,
        expected,
      }
      results.push(row)
      if (source === 'Delivery') {
        Object.assign(row, {
          verdict: 'Blocked',
          reason: 'Shipment fixture pending',
        })
        continue
      }
      const c = { id: 'test', lastProduct: 0, chat: [] }
      const r = await reply(state, c, text)
      const actual = r.human
        ? 'review'
        : r.cart
          ? 'order'
          : r.stop
            ? 'stop'
            : r.pause
              ? 'pause'
              : 'reply'
      const output = r.text || ''
      let ok = actual === expected && !!output
      if (source === 'Value')
        ok &&=
          output.includes('30.000') &&
          (/Mini (mahal|expensive)/.test(text)
            ? /7/.test(output)
            : output.includes('90.000'))
      if (source === 'Order')
        ok &&=
          r.cart.q === Number(text.split(' ')[2]) &&
          r.cart.price === (text.endsWith('Mini') ? 30000 : 90000) &&
          /CONFIRM|SETUJU/.test(output)
      if (source === 'Knowledge' && expected === 'reply')
        ok &&= output.includes('Sample')
      Object.assign(row, {
        actual,
        output,
        verdict: ok ? 'Matched' : 'Mismatch',
      })
    }
  }
  const revision = 'Offline sales v1'
  return {
    id: randomUUID(),
    benchmark: true,
    product: 'Sample',
    title: 'Sales review · 100',
    revision,
    model: 'Offline',
    status: 'Complete',
    at: Date.now(),
    results,
    fingerprint: createHash('sha256')
      .update(JSON.stringify({ revision, product, results }))
      .digest('hex')
      .slice(0, 12),
  }
}
