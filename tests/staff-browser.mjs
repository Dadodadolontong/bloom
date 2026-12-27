import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const server = spawn(process.execPath, ['src/server.mjs'], {
  env: {
    ...process.env,
    LIVE: '1',
    DB_FILE: ':memory:',
    ADMIN_PASSWORD: 'synthetic admin',
    HOOK_SECRET: 'sample',
    INSTANCE: 'demo',
    EVOLUTION_URL: '',
    PORT: '44180',
    PUBLIC_ORIGIN: '',
    BIND_ADDRESS: '127.0.0.1',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await once(server.stdout, 'data')
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => console.error(e))
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).first().click()
  const login = async (username, password) => {
    await page.locator('form[data-action=login] [name=username]').fill(username)
    await page.locator('form[data-action=login] [name=password]').fill(password)
    await click('Sign in')
  }
  await page.goto('http://127.0.0.1:44180')
  await login('admin', 'synthetic admin')
  await click('Settings')
  await click('Add staff')
  const account = {
    username: 'test.cs',
    name: 'Example CS',
    phone: '620000000011',
    password: 'synthetic staff password',
  }
  for (const [k, v] of Object.entries(account))
    await page.locator('dialog [name=' + k + ']').fill(v)
  await click('Continue')
  await page.getByRole('cell', { name: 'test.cs', exact: true }).waitFor()
  await click('Sign out')
  await login(account.username, account.password)
  await page.getByRole('heading', { name: 'Inbox', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Settings' }).count(), 0)
  await click('Response times')
  await page.getByText('First response performance').waitFor()
  await click('Sign out')
  await page.getByRole('heading', { name: 'Bloom · Sign in' }).waitFor()
  console.log('Staff login and sign-out passed')
} finally {
  await browser?.close()
  server.kill()
}
