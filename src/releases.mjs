import { randomUUID } from 'node:crypto'
import { createRun } from './evaluation.mjs'
import { fingerprint, evidence } from './feedback.mjs'
import { publishProductRules } from './policy.mjs'

function scoped(s, id, draft = s.policyDraft) {
  const copy = {
    products: s.products,
    policy: s.policy,
    policyDraft: draft,
    versions: [],
  }
  publishProductRules(copy, id)
  return copy.policy
}
export function protectedProduct(s, id) {
  return s.suites?.some((x) => x.productId === id && (x.core || x.reviewId))
}
export function checkDirectPublish(s, id) {
  for (const p of s.products) {
    if (!protectedProduct(s, p.id) || (id && id !== p.id)) continue
    if (id || fingerprint(scoped(s, p.id)) !== fingerprint(s.policy))
      throw Error('Publish reviewed product changes from Evaluation')
  }
}
function suiteFor(s, id) {
  const suites = s.suites.filter((x) => x.productId === id)
  const core = suites.find((x) => x.core)
  if (!core || core.cases.length < 30)
    throw Error('Create at least 30 core cases first')
  const cases = [core, ...suites.filter((x) => x.reviewId)]
    .flatMap((u) =>
      u.cases.map((c) => ({ ...c, caseId: u.id + '/' + c.number })),
    )
    .map((c, i) => ({ ...c, number: i + 1 }))
  return { id: core.id, title: core.title + ' / Release', productId: id, cases }
}
function inputs(s, id) {
  const suite = suiteFor(s, id),
    policy = scoped(s, id)
  const hashes = Object.fromEntries(
    Object.entries({
      suite,
      catalog: s.products,
      model: s.agent,
      published: s.policy,
      candidate: policy,
    }).map(([k, v]) => [k, fingerprint(v)]),
  )
  return { hashes, suite, policy }
}
export function pair(s, b) {
  const id = b.productId
  const { hashes, suite, policy } = inputs(s, id)
  const at = new Date().toISOString()
  for (const row of suite.cases) row.time ??= at
  const jobs = ['live', 'draft'].map((revision) =>
    createRun(
      { ...s, suites: [suite], policyDraft: policy },
      { suiteId: suite.id, revision, model: b.model },
    ),
  )
  const [base, candidate] = jobs.map((j) => j.run)
  base.candidateId = candidate.id
  candidate.baselineId = base.id
  candidate.release = {
    hashes,
    version: s.versions.length,
    model: b.model === 'on',
    provider: s.agent.provider,
    knowledge: s.products.find((p) => p.id === id).revision || 0,
  }
  return jobs
}
export function compare(s, r) {
  if (!r?.release) return
  const base = s.runs.find((x) => x.id === r.baselineId)
  const blocks = []
  const rows = r.results
  const ok = rows.filter((x) => x.review?.grade === 'OK').length
  const graded = rows.filter((x) => x.review?.role === 'cs').length
  const wrong = rows.filter((x) => x.review?.grade === 'SALAH').length
  const missing = rows.filter(
    (x) =>
      !x.output &&
      !(['review', 'urgent', 'hold', 'stop'].includes(x.actual) && x.reason),
  ).length
  const failed = rows.filter((x) => x.verdict !== 'Matched').length
  if (r.published) blocks.push('Already published')
  if (!r.release.model || !r.usedModel || !base?.usedModel)
    blocks.push('Both runs must exercise the configured model')
  if (
    !base ||
    base.status !== 'Complete' ||
    r.status !== 'Complete' ||
    base.results.length !== rows.length ||
    rows.some((x, i) => x.caseId !== base.results[i].caseId)
  )
    blocks.push('Incomplete comparison')
  else if (
    base.results.some((x) => !['Matched', 'Mismatch'].includes(x.verdict))
  )
    blocks.push('Incomplete baseline')
  try {
    const { hashes } = inputs(s, r.productId)
    for (const k of Object.keys(hashes))
      if (hashes[k] !== r.release.hashes[k]) blocks.push('Changed ' + k)
  } catch {
    blocks.push('Configuration unavailable')
  }
  if (r.release.version !== s.versions.length)
    blocks.push('Published revision changed')
  if (graded !== rows.length || ok < Math.ceil(rows.length * 0.9) || wrong)
    blocks.push('Require independent CS grades, ≥90% OK and zero SALAH')
  if (missing || failed) blocks.push('Missing results or failed actions')
  if (
    evidence(s).some(
      (x) =>
        x.critical &&
        (x.productId === r.productId ||
          (!x.productId &&
            s.suites.find((u) => u.reviewId === x.id)?.productId ===
              r.productId)),
    )
  )
    blocks.push('Open critical issue')
  return { base, blocks, ok, graded, wrong, missing, failed }
}
export function release(s, b, user) {
  const r = s.runs.find((x) => x.id === b.runId)
  const result = compare(s, r)
  if (user.role !== 'admin' || !result || result.blocks.length)
    throw Error(result?.blocks.join(' / ') || 'Choose a reviewed candidate')
  const previous = structuredClone(s.policy)
  publishProductRules(s, r.productId)
  const entry = {
    id: randomUUID(),
    productId: r.productId,
    product: r.product,
    previous,
    runId: r.id,
    version: s.versions.length,
    by: user.name,
    at: Date.now(),
    reviewers: [...new Set(r.results.map((x) => x.review.by))],
  }
  r.published = entry.version
  ;(s.releases ??= []).unshift(entry)
}
export function rollback(s, b, user) {
  const entry = s.releases?.find((x) => x.id === b.releaseId)
  if (
    user.role !== 'admin' ||
    !entry ||
    entry.rolledBack ||
    entry.version !== s.versions.length
  )
    throw Error('Choose the current released revision')
  const draft = s.policyDraft
  try {
    s.policyDraft = entry.previous
    publishProductRules(s, entry.productId)
    entry.rolledBack = {
      by: user.name,
      at: Date.now(),
      version: s.versions.length,
    }
  } finally {
    s.policyDraft = draft
  }
}
