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
