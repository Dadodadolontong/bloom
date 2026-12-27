import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unlinkSync } from 'node:fs'
import { seed, customer, order, day, fulfill, pay } from '../src/core.mjs'
import { defaults } from '../src/automation.mjs'

test(
  'dispatch rechecks takeover between customers, holds failures and replaces an expired checkout once',
  { timeout: 20000 },
  async () => {
    const file = join(tmpdir(), 'bloom-' + crypto.randomUUID() + '.sqlite')
    const s = seed(true)
    s.customers = []
    s.orders = []
    s.demo = false
    s.enabled = [false, true, false]
    s.automation = { ...defaults, quietStart: 0, quietEnd: 0 }
    const now = Date.now()
    for (let i = 0; i < 5; i++) {
      const c = customer(s, 'Synthetic ' + i, '6200000000' + i)
      c.consent = true
      if (i !== 4) c.sessionAt = now
      const o = order(s, c, 0, 1)
      o.at = now - 27 * day
      pay(s, o, o.at)
      fulfill(o, o.at)
    }
    const expired = order(s, s.customers[0], 1, 1)
    expired.expiresAt = now - 1
    const db = new DatabaseSync(file)
    db.exec('CREATE TABLE crm(id INTEGER PRIMARY KEY,data TEXT)')
    db.prepare('INSERT INTO crm VALUES(1,?)').run(JSON.stringify(s))
    db.close()
    const sent = []
    let release
    const started = new Promise((resolve) => {
      release = resolve
    })
    const mock = createServer(async (req, res) => {
      let raw = ''
      for await (const part of req) raw += part
      if (req.url === '/cart')
        return res.end(JSON.stringify({ url: 'https://example.invalid/new' }))
      const { number } = JSON.parse(raw)
      sent.push(number)
      if (sent.length === 1) {
        release()
        await new Promise((r) => setTimeout(r, 250))
      }
      if (number.endsWith('2')) res.writeHead(400)
      if (number.endsWith('3')) res.writeHead(503)
      res.end('{}')
    })
    mock.listen(0, '127.0.0.1')
    await once(mock, 'listening')
    const provider = 'http://127.0.0.1:' + mock.address().port
    const origin = 'http://127.0.0.1:44181'
    const child = spawn(process.execPath, ['src/server.mjs'], {
      env: {
        ...process.env,
        PORT: '44181',
        BIND_ADDRESS: '127.0.0.1',
        LIVE: '1',
        DB_FILE: file,
        ALLOW_REMINDERS: '1',
        INSTANCE: 'sample',
        ADMIN_PASSWORD: 'sample',
        HOOK_SECRET: 'sample',
        EVOLUTION_URL: provider,
        EVOLUTION_KEY: 'sample',
        CHECKOUT_URL: provider + '/cart',
        CHECKOUT_KEY: 'sample',
        TEMPLATE_URL: '',
        PUBLIC_ORIGIN: '',
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    let cookie = ''
    const api = (path, body = {}) =>
      fetch(origin + '/' + path, {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    try {
      await once(child.stdout, 'data')
      cookie = (await api('login', { password: 'sample' })).headers
        .get('set-cookie')
        .split(';')[0]
      const run = api('action', { action: 'run' })
      await Promise.race([
        started,
        run.then(() => {
          throw Error('Run exited before dispatch')
        }),
      ])
      const takeover = api('action', {
        action: 'mode',
        mode: 'Human',
        id: s.customers[1].id,
      })
      assert.equal((await takeover).status, 200)
      assert.equal((await run).status, 200)
      await api('action', { action: 'run' })
      assert.deepEqual(
        sent,
        [0, 2, 3].map((i) => s.customers[i].phone),
      )
      const result = await (await api('state')).json()
      assert.deepEqual(
        result.customers.map((c) => c.chat.find((m) => m.reminder)?.status),
        ['Submitted', undefined, 'Failed', 'Unconfirmed', undefined],
      )
      assert.equal(result.customers[3].mode, 'Human')
      const replace = () =>
        api('action', { action: 'replace', order: expired.id })
      assert.equal((await replace()).status, 200)
      assert.equal((await replace()).status, 400)
      const updated = await (await api('state')).json()
      const link = updated.orders[0]
      assert.equal(
        link.id,
        updated.orders.find((o) => o.id === expired.id).replacedBy,
      )
      assert.equal(
        (
          await api('action', {
            action: 'verify',
            order: link.id,
            reference: 'sample-payment',
          })
        ).status,
        200,
      )
      const verified = await (await api('state')).json()
      assert.equal(verified.orders[0].audit[0].actor, 'admin')
    } finally {
      const exit = once(child, 'exit')
      child.kill()
      await exit
      mock.close()
      unlinkSync(file)
    }
  },
)
