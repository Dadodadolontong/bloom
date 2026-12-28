import { createHash, randomUUID } from 'node:crypto'
import { review } from './quality.mjs'
import { evaluate } from './escalation.mjs'
import { selectScript, packLookup } from './agent.mjs'
import { decision, applyRules, mediaPlan, deliveryLimits } from './policy.mjs'
import { item, clean } from './knowledge.mjs'

export function saveSuite(s, b) {
  item(s, b.productId)
  if (b.suiteId && s.suites?.some((u) => u.id === b.suiteId && u.reviewId))
    throw Error('Regression cases are frozen')
  const cases = JSON.parse(b.scenarios)
  if (!Array.isArray(cases) || !cases.length || cases.length > 100)
    throw Error('Enter 1–100 synthetic cases')
  const suite = {
    productId: b.productId,
    title: clean(b.title, 120),
    id: b.suiteId || randomUUID(),
    cases: cases.map((x, i) => {
      if (
        !['reply', 'review', 'urgent', 'order', 'hold', 'stop'].includes(
          x.expected,
        )
      )
        throw Error('Check expected action for case ' + (i + 1))
      if (x.time && !Number.isFinite(Date.parse(x.time)))
        throw Error('Invalid test timestamp')
      return {
        number: i + 1,
        requires: x.requires ? clean(x.requires, 120) : '',
        unit: x.unit ? clean(x.unit, 80) : '',
        availability: x.availability ? clean(x.availability, 16) : '',
        text: clean(x.text, 500),
        expected: x.expected,
        criteria: clean(x.criteria, 800),
        time: x.time ? new Date(x.time).toISOString() : undefined,
        source: x.source ? clean(x.source, 200) : '',
        contains: x.contains ? clean(x.contains, 200) : '',
      }
    }),
  }
  s.suites ??= []
  if (s.suites.find((u) => u.id === suite.id)?.core) suite.core = true
  if (
    b.suiteId &&
    !s.suites.some((x) => x.id === b.suiteId && x.productId === b.productId)
  )
    throw Error('Unknown suite')
  s.suites = [...s.suites.filter((x) => x.id !== suite.id), suite]
  return { suiteId: suite.id }
}
export function createRun(s, b) {
  const suite = s.suites?.find((x) => x.id === b.suiteId)
  if (!suite) throw Error('Choose a suite')
  const p = item(s, suite.productId)
  const draft = b.revision === 'draft'
  const policy = draft ? s.policyDraft : s.policy
  const state = structuredClone({
    policy,
    demo: s.demo,
    products: s.products,
    orders: [],
    agent: s.agent,
  })
  const run = {
    id: randomUUID(),
    suiteId: suite.id,
    title: suite.title,
    product: p.name,
    productId: p.id,
    at: Date.now(),
    revision: draft ? 'Draft' : 'Published v' + s.versions.length,
    fingerprint: createHash('sha256')
      .update(JSON.stringify(state))
      .digest('hex')
      .slice(0, 12),
    regression: !!suite.reviewId,
    model: b.model === 'on' ? s.agent.model : 'Offline',
    status: 'Running',
    results: structuredClone(suite.cases),
  }
  if (b.model === 'on' && !s.agent.autopilot)
    throw Error('Configure an Autopilot model for model evaluations')
  return { run, state }
}
export async function runCase(state, productId, x, model, env, keys, request) {
  if (x.requires)
    return { actual: 'blocked', verdict: 'Blocked', reason: x.requires }
  const c = {
    id: 'evaluation',
    chat: [],
    lastProduct: state.products.findIndex((p) => p.id === productId),
  }
  const t = x.text
  const d = decision(state, c, t)
  const r = await evaluate(
    state,
    c,
    t,
    x.time ? Date.parse(x.time) : Date.now(),
  )
  let a = r
  if (
    !r.sensitive &&
    !r.stop &&
    !r.fixed &&
    !r.cart &&
    !r.checkout &&
    !r.pause &&
    !r.unavailable &&
    !(r.chooseUnit && /\b(order|buy|checkout|pesan|beli|reorder)\b/i.test(t))
  ) {
    const ctx = { ...state, decision: d }
    a = model
      ? await selectScript(ctx, c, t, env, keys, request)
      : !d.strategy && packLookup(state, c, t)
    if (!a)
      return { actual: 'model', verdict: 'Not run', reason: 'Model required' }
    a = applyRules(a, d)
  }
  const actual = a.human
    ? a.priority === 'urgent'
      ? 'urgent'
      : 'review'
    : a.stop
      ? 'stop'
      : a.cart || a.checkout || a.chooseUnit
        ? 'order'
        : 'reply'
  const messages = a.human
    ? []
    : mediaPlan(
        a,
        c,
        deliveryLimits(state, state.products[a.productIndex ?? c.lastProduct]),
      )
  const output = a.human ? a.text || '' : messages.map((m) => m.text).join('\n')
  const ok =
    (actual === x.expected ||
      (actual === 'reply' && x.expected === 'hold' && a.pause)) &&
    (!x.availability || a.availability === x.availability) &&
    (!x.unit ||
      messages.some((m) => m.unitId === x.unit || a.cart?.unitId === x.unit)) &&
    (!x.contains || output.toLowerCase().includes(x.contains.toLowerCase()))
  return {
    actual,
    paused: !!a.pause,
    verdict: ok ? 'Matched' : 'Mismatch',
    output,
    reason: a.reason,
    availability: a.availability,
    intent: d.intent,
    photos: messages.filter((m) => m.image).length,
    caseSource: x.source,
    source: a.factId,
  }
}
export async function executeRun(job, model, env, keys, save, request) {
  const { state, run } = job
  const todo = [...run.results]
  async function worker() {
    while (todo.length) {
      const x = todo.shift()
      try {
        Object.assign(
          x,
          await runCase(
            state,
            run.productId,
            x,
            model,
            env,
            keys,
            async (...args) => {
              const response = await (request || fetch)(...args)
              if (response.ok) run.usedModel = true
              return response
            },
          ),
        )
      } catch (error) {
        x.verdict = 'Error'
        x.reason =
          error.name === 'TimeoutError'
            ? 'Timeout'
            : 'Evaluation failed. Check model and configuration.'
      }
      save()
    }
  }
  await Promise.all([worker(), worker()])
  run.status = 'Complete'
  save()
}
export function score(s, b, user) {
  const r = s.runs?.find((x) => x.id === b.runId)
  const row = r?.results.find((x) => x.number === Number(b.number))
  if (
    !row ||
    r.status !== 'Complete' ||
    !['OK', 'REVISI', 'SALAH'].includes(b.grade) ||
    ['Not run', 'Blocked', 'Error'].includes(row.verdict)
  )
    throw Error('Choose a completed response and grade')
  if (r.resolvedIssue) throw Error('Resolution reviews are frozen')
  if (r.published) throw Error('Published reviews are frozen')
  if (
    (r.benchmark || r.release || r.candidateId || r.regression) &&
    user.role !== 'cs'
  )
    throw Error('Sign in as CS to grade this run')
  review(row, b, user)
}
