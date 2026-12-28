import assert from 'node:assert/strict'
export async function reviewRelease(page, login, click, account) {
  const origin = new URL(page.url()).origin
  async function post(data, path = 'action') {
    const response = await page.request.post(origin + '/' + path, {
      data,
      headers: { Origin: origin },
    })
    const json = await response.json()
    assert.ok(response.ok(), json.error)
    return json
  }
  await login('admin', 'synthetic admin')
  await page.getByRole('button', { name: 'Evaluation', exact: true }).waitFor()
  const { products, customers } = await post({}, 'state')
  const [first, other] = products
  const productId = first.id
  await post({
    action: 'agent',
    provider: 'custom',
    model: 'test-only',
    autopilot: 'on',
  })
  await post({
    action: 'rule',
    intent: 'Escalate example',
    scope: productId,
    effect: 'review',
    phrases: 'special request',
  })
  await post({
    action: 'rule',
    intent: 'Keep saved',
    scope: other.id,
    effect: 'review',
    phrases: 'different request',
  })
  const id = customers[0].id
  await post({ action: 'mode', id, mode: 'Autopilot' })
  await post({ action: 'simulate', id, text: 'Hello ' + first.name })
  await click('Evaluation')
  await click('Create 30 core cases')
  await page.getByRole('button', { name: 'Compare product rules' }).waitFor()
  const { suites } = await post({}, 'evaluation')
  const suiteId = suites.find((x) => x.productId === productId && x.core).id
  const scenarios = [
    {
      text: first.name + ' special request',
      expected: 'review',
      criteria: 'Synthetic routing fixture',
    },
    ...suites.find((x) => x.id === suiteId).cases,
  ]
  await post({
    action: 'suite',
    suiteId,
    productId,
    title: 'Routing fixture',
    scenarios: JSON.stringify(scenarios),
  })
  await page.locator('[data-action=compareRules] [name=model]').check()
  await click('Compare product rules')
  await page.getByText('Open baseline', { exact: true }).waitFor()
  for (let i = 0; i < 60; i++) {
    if ((await post({}, 'evaluation')).run.status === 'Complete') break
    await page.waitForTimeout(100)
  }
  await click('Refresh results')
  await page.getByText('Compare replies and actions', { exact: true }).click()
  await page
    .getByText(/1 · Improved/)
    .first()
    .waitFor()
  const { run } = await post({}, 'evaluation')
  assert.equal(run.status, 'Complete')
  assert.deepEqual(
    run.results
      .filter((x) => x.verdict !== 'Matched')
      .map((x) => [x.text, x.actual, x.reason]),
    [],
  )
  await click('Sign out')
  await login(account.username, account.password)
  await page.getByRole('heading', { name: 'Inbox', exact: true }).waitFor()
  await click('Grade AI reply')
  await page.locator('dialog [name=grade]').selectOption('REVISI')
  await page.locator('dialog [name=category]').selectOption('Tone')
  await page.locator('dialog [name=note]').fill('Shorten greeting')
  await click('Continue')
  await click('REVISI')
  await page
    .locator('dialog [name=note]')
    .fill('Shorten greeting and ask one question')
  await click('Continue')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  const chat = (await post({}, 'state')).customers[0].chat
  assert.equal(chat.length, 3)
  assert.equal(chat.at(-1).quality.previousReviews.length, 1)
  for (const x of run.results.slice(1))
    await post({
      action: 'gradeCase',
      runId: run.id,
      number: x.number,
      grade: 'OK',
    })
  await click('Evaluation')
  await page.locator('.result-case summary').first().click()
  await click('Grade response')
  await page.locator('dialog [name=grade]').selectOption('OK')
  await click('Continue')
  await page.getByText('Ready for publication', { exact: true }).waitFor()
  await click('Sign out')
  await login('admin', 'synthetic admin')
  await click('Evaluation')
  await click('Publish reviewed rules')
  await page.getByRole('button', { name: 'Roll back product' }).waitFor()
  const published = await post({}, 'state')
  assert.deepEqual(
    published.policy.rules.map((x) => x.scope),
    [productId],
  )
  await click('Roll back product')
  await page.getByText(/Rolled back by/).waitFor()
  const restored = await post({}, 'state')
  assert.equal(restored.policy.rules.length, 0)
  assert.equal(restored.policyDraft.rules.length, 2)
  console.log('Synthetic publication and rollback passed')
}
