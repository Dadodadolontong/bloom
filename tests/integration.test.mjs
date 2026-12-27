import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
test('authenticated Evolution events, replay, checkout, payment and takeover', async () => {
  const sent = []
  let rejectNotice = false
  let release
  const hold = new Promise((resolve) => {
    release = resolve
  })
  const mock = createServer(async (req, res) => {
    if (req.url.startsWith('/instance/')) {
      if (req.headers.apikey !== 'sample') {
        res.writeHead(403)
        return res.end()
      }
      return res.end(
        JSON.stringify(
          req.url === '/instance/connectionState/test'
            ? { instance: { state: 'close' } }
            : { base64: 'data:image/png;base64,TEST', code: 'private' },
        ),
      )
    }
    let raw = ''
    for await (const part of req) raw += part
    if (req.url === '/model') {
      if (raw.includes('Assess whether the staff reply'))
        return res.end(
          JSON.stringify({ choices: [{ message: { content: 'RESOLVED' } }] }),
        )
      if (raw.includes('delayed')) await hold
      if (raw.includes('Product photo test')) {
        const content = raw.includes('Classify the latest')
          ? 'GENERAL:0'
          : raw.includes('Review a draft')
            ? 'OK'
            : 'Ini pilihan kemasannya, Kak.'
        return res.end(JSON.stringify({ choices: [{ message: { content } }] }))
      }
      return res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: raw.includes('Classify the latest')
                  ? 'ASK'
                  : 'Pending review',
              },
            },
          ],
        }),
      )
    }
    sent.push([req.url, JSON.parse(raw)])
    if (rejectNotice && raw.includes('Saya teruskan')) {
      res.writeHead(400)
      return res.end()
    }
    res.end(JSON.stringify({ url: 'https://example.invalid/cart' }))
  })
  mock.listen(0, '127.0.0.1')
  await once(mock, 'listening')
  const base = 'http://127.0.0.1:' + mock.address().port,
    origin = 'http://127.0.0.1:44178'
  const child = spawn(process.execPath, ['src/server.mjs'], {
    env: {
      ...process.env,
      PORT: '44178',
      PUBLIC_ORIGIN: 'https://crm.example.test',
      DB_FILE: ':memory:',
      LIVE: '1',
      INSTANCE: 'test',
      ADMIN_PASSWORD: 'sample',
      HOOK_SECRET: 'sample',
      EVOLUTION_KEY: 'sample',
      EVOLUTION_URL: base,
      CHECKOUT_URL: base + '/cart',
      CHECKOUT_KEY: 'sample',
      MODEL_URL: base + '/model',
      MODEL_KEY: 'sample-model-key',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    await once(child.stdout, 'data')
    const proxy = (host, site) =>
      new Promise((resolve, reject) => {
        const req = request(
          origin + '/login',
          {
            method: 'POST',
            headers: { host, origin: site, 'content-type': 'application/json' },
          },
          (res) => {
            res.resume()
            resolve(res)
          },
        )
        req.on('error', reject)
        req.end(JSON.stringify({ password: 'sample' }))
      })
    const domain = 'crm.example.test'
    const login = await proxy(domain, 'https://' + domain)
    assert.equal(login.statusCode, 200)
    assert.match(login.headers['set-cookie'][0], /; Secure/)
    for (const [host, site] of [
      [domain, 'http://' + domain],
      [domain, 'https://other.example.test'],
      ['other.example.test', 'https://' + domain],
      [domain, origin],
    ])
      assert.equal((await proxy(host, site)).statusCode, 403)
    let cookie = ''
    const api = (path, body = {}, authorization = 'Bearer sample') =>
      fetch(origin + '/' + path, {
        method: 'POST',
        headers: {
          origin,
          cookie,
          authorization,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      })
    assert.equal((await api('state')).status, 401)
    assert.equal((await api('whatsapp', { pair: true })).status, 401)
    cookie = (await api('login', { password: 'sample' })).headers
      .get('set-cookie')
      .split(';')[0]
    const state = async () => (await api('state')).json()
    assert.equal((await api('public', { event: 'pay' })).status, 404)
    assert.equal(
      (await api('action', { action: 'rehearse', kind: 'sale', cmd: 'view' }))
        .status,
      400,
    )
    assert.equal(
      (
        await api('action', {
          action: 'shipment',
          status: 'Packed',
          version: 0,
        })
      ).status,
      400,
    )
    assert.deepEqual(await (await api('whatsapp', { pair: true })).json(), {
      state: 'close',
      qr: 'data:image/png;base64,TEST',
    })
    const event = (id, conversation) => ({
      instance: 'test',
      event: 'messages.upsert',
      data: {
        key: { id, remoteJid: '620000000000@s.whatsapp.net' },
        message: { conversation },
      },
    })
    assert.equal((await api('evolution', event('0', 'Hi'), 'bad')).status, 403)
    const globalMode = (enabled) =>
      api('action', { action: 'globalAutopilot', enabled })
    assert.equal((await state()).globalAutopilot, true)
    assert.equal((await globalMode('false')).status, 400)
    await globalMode(false)
    await api('evolution', event('paused-new', 'Halo'))
    assert.equal((await state()).customers[0].chat.length, 1)
    assert.equal(sent.length, 0)
    await globalMode(true)
    await api('action', {
      action: 'agent',
      provider: 'custom',
      model: 'test',
      language: 'Bahasa Indonesia',
      autopilot: 'on',
    })
    await api('evolution', event('greeting', 'Halo'))
    const id = (await state()).customers[0].id
    await api('evolution', event('greeting', 'Halo'))
    for (let i = 0; i < 50 && (await state()).generating.length; i++)
      await new Promise((r) => setTimeout(r, 20))
    assert.equal((await state()).customers[0].mode, 'Autopilot')
    assert.equal(sent.length, 1)
    assert.match(sent.pop()[1].text, /Halo Kak/)
    await api('evolution', event('pending', 'delayed'))
    assert.deepEqual((await state()).generating, [id])
    await globalMode(false)
    assert.deepEqual((await state()).generating, [])
    await api('evolution', event('paused-existing', 'Halo'))
    assert.equal((await state()).customers[0].mode, 'Autopilot')
    await globalMode(true)
    await api('action', { action: 'agent', provider: 'local' })
    await api('action', {
      action: 'product',
      name: 'Sample',
      days: 30,
      price: 500,
      stock: 3,
      info: 'test',
    })
    await api('evolution', event('2', 'buy Sample'))
    await api('evolution', event('3', 'confirm'))
    await api('evolution', event('3', 'confirm'))
    assert.deepEqual(
      sent.map((x) => x[0]),
      ['/message/sendText/test', '/cart', '/message/sendText/test'],
    )
    const data = {
      id: sent[1][1].id,
      currency: 'IDR',
      total: 500,
      status: 'paid',
    }
    assert.equal((await api('payment', { ...data, total: 100 })).status, 400)
    await api('payment', data)
    assert.ok((await state()).orders[0].paid)
    assert.ok(sent[1][1].expiresAt > Date.now())
    await api('payment', data)
    const refund = {
      ...data,
      status: 'refund',
      reference: 'sample-gateway',
      amount: 100,
    }
    assert.equal((await api('payment', refund, 'bad')).status, 403)
    assert.equal((await api('payment', refund)).status, 200)
    assert.equal((await api('payment', refund)).status, 200)
    const reconciled = (await state()).orders[0]
    assert.equal(reconciled.refundAmount, 100)
    assert.deepEqual(
      reconciled.audit.map((x) => x.type),
      ['Payment', 'Refund'],
    )
    assert.equal((await api('payment', { ...refund, amount: 101 })).status, 400)
    await api('action', { action: 'mode', id, mode: 'Human' })
    await globalMode(false)
    await globalMode(true)
    assert.equal((await state()).customers[0].mode, 'Human')
    await api('evolution', event('4', 'reorder'))
    const alternate = event('5', 'hello')
    alternate.data.key.remoteJidAlt = alternate.data.key.remoteJid
    alternate.data.key.remoteJid = '123@lid'
    await api('evolution', alternate)
    assert.equal((await state()).customers[0].chat.at(-1).text, 'hello')
    alternate.data.key.remoteJid = '123@g.us'
    alternate.data.key.id = '6'
    alternate.data.message.conversation = 'group'
    await api('evolution', alternate)
    assert.equal((await state()).customers[0].chat.at(-1).text, 'hello')
    assert.equal(sent.length, 3)
    await api('action', {
      action: 'agent',
      provider: 'openai',
      model: 'test',
      token: 'synthetic-key',
    })
    assert(!JSON.stringify(await state()).includes('synthetic-key'))
    await api('action', {
      action: 'agent',
      provider: 'custom',
      model: 'test',
      copilot: 'on',
    })
    await api('action', { action: 'mode', id, mode: 'Copilot' })
    await api('evolution', event('7', 'Hi'))
    for (let i = 0; i < 50 && (await state()).generating.length; i++)
      await new Promise((r) => setTimeout(r, 20))
    assert.equal((await state()).customers[0].draft, 'Pending review')
    await api('evolution', event('8', 'delayed'))
    assert.deepEqual((await state()).generating, [id])
    await api('action', { action: 'mode', id, mode: 'Human' })
    release()
    await new Promise((r) => setTimeout(r, 100))
    assert.equal((await state()).customers[0].draft, '')
    assert.equal(sent.length, 3)
    const media = Buffer.from([
      255, 216, 255, 224, 0, 4, 0, 0, 255, 217,
    ]).toString('base64')
    await api('action', {
      action: 'product',
      index: 0,
      name: 'Sample',
      info: 'Example information',
      units: [
        {
          label: 'Box @10 sachet',
          stock: 8,
          price: 600,
          days: 30,
          image: 'data:image/jpeg;base64,' + media,
        },
        {
          label: 'Pack @20 sachet',
          stock: 2,
          price: 800,
          days: 30,
          image: 'data:image/jpeg;base64,' + media,
        },
      ],
    })
    await api('action', {
      action: 'agent',
      provider: 'custom',
      model: 'test',
      autopilot: 'on',
    })
    await api('action', { action: 'mode', id, mode: 'Autopilot' })
    await api('evolution', event('photo', 'Product photo test Sample'))
    for (let i = 0; i < 200 && (await state()).generating.length; i++)
      await new Promise((r) => setTimeout(r, 20))
    assert.equal(sent.length, 6)
    assert.equal(sent[3][0], '/message/sendMedia/test')
    assert.equal(sent[3][1].media, media)
    assert.equal(sent[3][1].mediatype, 'image')
    assert.match(sent[3][1].caption, /Box @10 sachet\nRp600.*Rp60\/sachet/)
    assert.equal(sent[4][0], '/message/sendMedia/test')
    assert.match(sent[4][1].caption, /Pack @20 sachet\nRp800.*Rp40\/sachet/)
    assert.equal(sent[5][0], '/message/sendText/test')
    assert.match(sent[5][1].text, /Pack isi 20 sachet/)
    await api('evolution', event('interrupt', 'Harga Sample?'))
    for (let i = 0; i < 30 && sent.length === 6; i++)
      await new Promise((r) => setTimeout(r, 20))
    assert.equal(sent.length, 7)
    await api('action', { action: 'mode', id, mode: 'Human' })
    await new Promise((r) => setTimeout(r, 950))
    assert.equal(sent.length, 7)
    const adminCookie = cookie
    const staff = {
      action: 'staffAccount',
      name: 'Sample Agent',
      username: 'agent.one',
      password: 'synthetic test password',
      phone: '620000000099',
      enabled: 'on',
      alerts: 'on',
    }
    assert.equal((await api('action', staff)).status, 200)
    const { team } = await state()
    assert.equal(team.length, 1)
    assert.equal(team[0].digest, undefined)
    assert.equal(team[0].password, undefined)
    await api('action', { action: 'mode', mode: 'Autopilot', id })
    await api('evolution', event('handoff', 'admin'))
    await api('evolution', event('handoff', 'admin'))
    await api('evolution', event('follow-up', 'Are you there?'))
    for (let i = 0; i < 50 && sent.length < 10; i++)
      await new Promise((r) => setTimeout(r, 20))
    assert.equal(sent.length, 10)
    assert.notEqual(sent[7][1].number, staff.phone)
    assert.match(sent[7][1].text, /teruskan/i)
    const notice = (await state()).customers[0].chat.at(-2)
    assert.equal(notice.acknowledgement, true)
    assert.equal(notice.response, undefined)
    assert.equal(sent[8][1].number, staff.phone)
    assert.match(sent[8][1].text, /dialihkan/)
    assert.match(
      sent[8][1].text,
      /Alasan: Pelanggan meminta berbicara dengan staf/,
    )
    assert.match(
      sent[9][1].text,
      /Alasan: Pelanggan meminta berbicara dengan staf/,
    )
    assert.match(sent[9][1].text, /Pesan baru/)
    assert.ok(!sent[9][1].text.includes('Are you there'))
    const staffLogin = await api('login', {
      username: staff.username,
      password: staff.password,
    })
    const staffCookie = staffLogin.headers.get('set-cookie').split(';')[0]
    cookie = staffCookie
    const waiting = await (await api('cs-queue')).json()
    assert.equal(waiting[0].count, 2)
    assert.equal((await state()).team, undefined)
    for (const action of [
      'startPilot',
      'closePilot',
      'backup',
      'automation',
      'verify',
      'refund',
    ]) {
      assert.equal(
        (await api('action', { action, windowDays: 60, treatment: 80 })).status,
        400,
      )
    }
    assert.equal((await state()).audit, undefined)
    assert.equal((await state()).pilot, undefined)
    assert.equal((await api('action', { action: 'run' })).status, 403)
    assert.equal((await state()).user.id, team[0].id)
    assert.equal((await api('action', staff)).status, 400)
    assert.equal((await api('whatsapp')).status, 403)
    await api('action', { action: 'send', id, text: 'Happy to help' })
    const messages = (await state()).customers[0].chat
    assert.ok(messages.some((m) => m.role === 'agent' && m.response))
    assert.equal(messages.at(-1).actor.id, team[0].id)
    assert.equal(messages.at(-1).response.count, 2)
    const resolved = (await state()).customers[0]
    assert.equal(sent.at(-1)[1].text, 'Happy to help')
    assert.equal(resolved.handoffs.at(-1).reason, waiting[0].reason)
    assert.equal(messages.at(-1).response.reason, waiting[0].reason)
    assert.equal(resolved.reason, '')
    assert.ok(!messages.some((m) => m.text.includes(waiting[0].reason)))
    assert.deepEqual(await (await api('cs-queue')).json(), [])
    for (
      let i = 0;
      i < 40 && (await state()).customers[0].recovery.checking;
      i++
    )
      await new Promise((r) => setTimeout(r, 20))
    assert.ok((await state()).customers[0].recovery.resolved)
    await api('evolution', event('closed', 'Terima kasih, sudah jelas'))
    assert.equal((await state()).recoveryStatus[id].minutes, 5)
    assert.deepEqual(await (await api('cs-queue')).json(), [])
    await api('evolution', event('new-order', 'Harga Sample?'))
    assert.equal((await state()).customers[0].mode, 'Autopilot')
    assert.equal((await state()).recoveryStats.auto, 1)
    rejectNotice = true
    await api('evolution', event('medical', 'Boleh diminum saat hamil?'))
    const failed = (await state()).customers[0]
    assert.equal(failed.recovery.sensitive, true)
    assert.equal(failed.chat.at(-1).status, 'Failed')
    assert.equal(failed.mode, 'Human')
    assert.match(failed.waiting.reason, /kesehatan.*belum terkonfirmasi/)
    assert.equal(
      (await api('action', { action: 'mode', mode: 'Autopilot', id })).status,
      400,
    )
    assert.equal(
      (await api('action', { action: 'recoveryControl', mode: 'resolve', id }))
        .status,
      400,
    )
    assert.equal(
      (await api('action', { action: 'recoverySettings', id })).status,
      400,
    )
    cookie = (await api('login', { password: 'sample' })).headers
      .get('set-cookie')
      .split(';')[0]
    assert.notEqual(cookie, adminCookie)
    await api('action', {
      ...staff,
      userId: team[0].id,
      enabled: '',
      password: '',
    })
    cookie = staffCookie
    assert.equal((await api('state')).status, 401)
    assert.equal(
      (
        await api('login', {
          username: staff.username,
          password: staff.password,
        })
      ).status,
      401,
    )
  } finally {
    child.kill()
    mock.close()
  }
})
