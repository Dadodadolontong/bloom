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
