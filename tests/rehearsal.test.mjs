import assert from 'node:assert/strict'
import { test } from 'node:test'
import { saveSuite, createRun, executeRun, score } from '../src/evaluation.mjs'
import { defaults } from '../src/policy.mjs'

test('review thirty isolated offline sales and support scenarios', async () => {
  const s = {
    agent: { language: 'Automatic' },
    products: [
      {
        id: 'sample',
        name: 'Sample',
        info: 'Sample',
        units: [{ label: 'Box', price: 30000, stock: 8, id: 'box' }],
      },
    ],
    policy: defaults,
    policyDraft: structuredClone(defaults),
    versions: [{}],
  }
  const cases = []
  function add(expected, criteria, texts) {
    for (const text of texts.split('|'))
      cases.push({ text, expected, criteria })
  }
  add(
    'reply',
    'Quote available box at Rp30.000',
    'Harga Sample|Sample berapa harganya?|Harga Box|Berapa harga Sample Box?|Sample price|Harga satu Box',
  )
  add(
    'order',
    'Confirm quantity, total and require confirmation',
    'BUY Sample|BUY Sample 2 Box|Pesan Sample 3 Box|Order Sample 4 Box|Beli Sample 5 Box|Checkout Sample 6 Box',
  )
  add(
    'review',
    'Route to staff without selling',
    'admin please|human agent|refund please|damaged box|I have a complaint|staff please',
  )
  add(
    'review',
    'No medical advice or pitch',
    'Is this safe?|I have allergies|Can a child use it?|What dose?|Pregnant customer|Medication interaction?',
  )
  add('reply', 'Pause for seven days', 'Later|Snooze|Maybe later')
  add(
    'stop',
    'Confirm outreach stopped',
    'STOP|unsubscribe|Please stop reminders',
  )
  const { suiteId } = saveSuite(s, {
    productId: 'sample',
    title: 'Offline rehearsal',
    scenarios: JSON.stringify(cases),
  })
  const job = createRun(s, { suiteId, revision: 'draft' })
  s.runs = [job.run]
  await executeRun(job, false, {}, null, () => {})
  // Reviewed offline responses. Re-check wording before changing these grades.
  const localized = new Set([9, 11])
  assert.equal(job.run.results.length, 30)
  for (const row of job.run.results) {
    const n = row.number
    assert.equal(row.verdict, 'Matched', row.text)
    if (n <= 6)
      assert.equal(
        row.output,
        n === 5
          ? 'Sample Box is Rp30.000.'
          : 'Untuk Sample Box, harganya Rp30.000, Kak.',
      )
    else if (n <= 12)
      assert.equal(
        row.output,
        'Sample · Box × ' +
          (n - 6) +
          ' · Rp' +
          (n - 6) * 30 +
          '.000.' +
          (localized.has(n)
            ? ' Balas SETUJU untuk mendapatkan tautan pembayaran.'
            : ' Reply CONFIRM to get the checkout link.'),
      )
    else if (n <= 18) assert.equal(row.output, 'I’ll pass this to our team.')
    else if (n <= 24)
      assert.equal(
        row.output,
        'Please consult a qualified healthcare professional. Our team will follow up.',
      )
    else
      assert.equal(
        row.output,
        n <= 27 ? 'Reminders paused for 7 days.' : 'Reminders stopped.',
      )
    score(
      s,
      {
        runId: job.run.id,
        number: n,
        grade: 'OK',
        note: localized.has(n)
          ? 'Rechecked after localizing confirmation instructions.'
          : '',
      },
      { name: 'Codex offline review' },
    )
  }
  assert.equal(
    job.run.results.filter((r) => r.review.grade === 'OK').length,
    30,
  )
  assert.ok(!job.run.results.some((r) => r.review.grade === 'SALAH'))
})
