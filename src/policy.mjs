import { resolveCatalog } from './core.mjs'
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
  if (b.remove) {
    if (i >= 0) rules.splice(i, 1)
    return
  }
  const r = fields(
    {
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
    !r.intent ||
    ![
      'global',
      ...s.products.flatMap((p) => [p.id, 'category/' + p.category]),
    ].includes(r.scope) ||
    !['respond', 'review', 'text only', 'clarify', 'no comparison'].includes(
      r.effect,
    ) ||
    (r.effect === 'clarify' && !r.fallback)
  )
    throw Error('Check intent, scope, action and clarification')
  r.id = rules[i]?.id ?? crypto.randomUUID()
  if (i < 0) rules.push(r)
  else rules[i] = r
}
export function decision(s, c, text) {
  const t = text.toLowerCase()
  const { product: p } = resolveCatalog(s, c, text)
  const scopes = [
    'global',
    p?.category ? 'category/' + p.category : null,
    p?.id,
  ]
  const rules = (s.policy?.rules ?? [])
    .filter(
      (r) =>
        scopes.includes(r.scope) &&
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
        (x.effect !== r.effect || x.fallback !== r.fallback),
    ),
  )
  const hold = rules.find((r) => r.effect === 'review')
  return {
    product: p?.id,
    intent: rules.at(-1)?.intent,
    reason: hold
      ? hold.reason || hold.intent
      : conflict
        ? 'Conflicting playbooks'
        : '',
    instructions: rules.map((r) => r.instructions).filter(Boolean),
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
  const targets = new Set([
    'global',
    ...s.products.flatMap((p) => [p.id, 'category/' + p.category]),
  ])
  if (next.rules.some((r) => !targets.has(r.scope)))
    throw Error('A playbook refers to a missing product or category')
  s.policy = structuredClone(next)
  s.policyDraft = structuredClone(next)
  snapshot(s)
}
