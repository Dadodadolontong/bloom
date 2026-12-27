import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

test('scheduler escalates an unanswered chat and silently resumes only after resolution', async () => {
  const clock = `
 let requests=0
 globalThis.fetch=async()=>++requests===1?new Response('',{status:503}):Response.json({choices:[{message:{content:'ASK'}}]})
 let offset=0
 const now=Date.now
 Date.now=()=>now()+offset
 const interval=globalThis.setInterval
 globalThis.setInterval=(cb,ms)=>ms===15000?process.on('message',async n=>{
 offset+=n*60000
 await cb()
 process.send('done')
 }):interval(cb,ms)
 `
  const child = spawn(
    process.execPath,
    [
      '--import',
      'data:text/javascript,' + encodeURIComponent(clock),
      'src/server.mjs',
    ],
    {
      env: {
        ...process.env,
        PORT: '44187',
        DB_FILE: ':memory:',
        LIVE: '0',
        ADMIN_PASSWORD: '',
        MODEL_KEY: 'mock',
        MODEL_URL: 'http://127.0.0.1:44187/mock',
      },
      stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
    },
  )
  try {
    await once(child.stdout, 'data')
    const origin = 'http://127.0.0.1:44187'
    async function api(path, body = {}) {
      const res = await fetch(origin + '/' + path, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      assert.equal(res.status, 200, data.error)
      return data
    }
    const tick = async (n) => {
      const done = once(child, 'message')
      child.send(n)
      await done
    }
    const state = async () => (await api('state')).customers[0]
    const { id } = await state()
    await api('action', { action: 'mode', mode: 'Autopilot', id })
    await api('action', { action: 'simulate', id, text: 'admin' })
    await tick(10)
    assert.ok((await state()).waiting.reminded)
    await tick(20)
    assert.ok((await state()).waiting.supervised)
    await tick(120)
    assert.equal((await state()).mode, 'Human')
    await api('action', {
      action: 'send',
      id,
      text: 'Sebentar, saya cek dulu.',
    })
    await tick(60)
    assert.equal((await state()).mode, 'Human')
    await api('action', {
      action: 'send',
      id,
      text: 'Here is your requested product information.',
    })
    await api('action', {
      action: 'simulate',
      id,
      text: 'Terima kasih, sudah jelas.',
    })
    const before = await state()
    await tick(4)
    assert.equal((await state()).mode, 'Human')
    await tick(1)
    const after = await state()
    assert.equal(
      after.mode,
      'Autopilot',
      JSON.stringify([after.recovery, after.waiting]),
    )
    assert.deepEqual(after.chat, before.chat)
    assert.equal(after.handoffs.at(-1).kind, 'Recovery')
    assert.ok(
      after.staffContext.includes(
        'Here is your requested product information.',
      ),
    )
    await api('action', {
      action: 'agent',
      provider: 'custom',
      model: 'mock',
      autopilot: 'on',
    })
    await api('action', { action: 'simulate', id, text: 'Halo' })
    const idle = async () => {
      for (let i = 0; i < 30 && (await api('state')).generating.length; i++)
        await new Promise((r) => setTimeout(r, 10))
    }
    await idle()
    assert.ok((await state()).recovery?.retryAt)
    await tick(1)
    await idle()
    assert.equal((await state()).mode, 'Autopilot')
    const count = (await state()).chat.length
    assert.equal(count, after.chat.length + 3)
    const turn = (await state()).chat.slice(after.chat.length)
    assert.equal(turn[0].text, 'Halo')
    assert.equal(turn[1].acknowledgement, true)
    assert.equal(turn[2].acknowledgement, undefined)
    await tick(10)
    assert.equal((await state()).chat.length, count)
  } finally {
    child.kill()
  }
})
