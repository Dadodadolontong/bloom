import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
test('authenticated Evolution events, replay, checkout, payment and takeover', async () => {
  const sent = []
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
  } finally {
    child.kill()
    mock.close()
  }
})
