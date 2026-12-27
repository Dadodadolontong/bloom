import assert from 'node:assert/strict'
const { EVOLUTION_KEY, EVOLUTION_URL, INSTANCE, HOOK_SECRET } = process.env
assert(EVOLUTION_KEY && EVOLUTION_URL && INSTANCE === 'bloom' && HOOK_SECRET)
async function api(path, body) {
  const res = await fetch(EVOLUTION_URL + path, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: EVOLUTION_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw Error(path + ' returned ' + res.status)
  return res.json()
}
const list = await api('/instance/fetchInstances')
if (!list.some((x) => x.name === INSTANCE)) {
  await api('/instance/create', {
    instanceName: INSTANCE,
    integration: 'WHATSAPP-BAILEYS',
    qrcode: false,
    groupsIgnore: true,
    syncFullHistory: false,
    readMessages: false,
    readStatus: false,
    alwaysOnline: false,
  })
  console.log('Created instance')
}
const url = 'http://crm:4318/evolution'
await api('/webhook/set/' + INSTANCE, {
  webhook: {
    enabled: true,
    url,
    events: ['MESSAGES_UPSERT'],
    byEvents: false,
    base64: false,
    headers: { Authorization: 'Bearer ' + HOOK_SECRET },
  },
})
const hook = await api('/webhook/find/' + INSTANCE)
assert(
  hook.enabled && hook.url === url && hook.events.includes('MESSAGES_UPSERT'),
)
const state = await api('/instance/connectionState/' + INSTANCE)
console.log('Webhook enabled. Connection:', state.instance.state)
