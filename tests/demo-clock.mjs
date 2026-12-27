if (process.env.LIVE !== '0' || process.env.DB_FILE !== ':memory:')
  throw Error('In-memory demo only')
let offset = 0
const realNow = Date.now
Date.now = () => realNow() + offset
process.on('message', (days) => {
  if (!Number.isInteger(days) || days < 1 || days > 90)
    throw Error('Invalid advance')
  const next = new Date(Date.now() + days * 86400000)
  next.setUTCHours(3, 0, 0, 0)
  offset = next.getTime() - realNow()
  process.send(Date.now())
})
await import('../src/server.mjs')
