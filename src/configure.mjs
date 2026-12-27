import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const data = ['ADMIN_PASSWORD', 'HOOK_SECRET', 'EVOLUTION_KEY', 'PG_PASSWORD']
  .map((k) => k + '=' + randomBytes(24).toString('hex'))
  .join('\n')
writeFileSync('.env.bloom', data + '\n', { flag: 'wx', mode: 0o600 })
