import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

// This optional test explicitly calls the model on this machine with made-up material.
const origin = 'http://localhost:' + Number(process.env.OLLAMA_PORT || 4319)
const state = await fetch(origin + '/api/status').then((r) => r.json())
assert.equal(state.mode, 'live')
assert.equal(state.provider, '127.0.0.1:11434')
const options =
  process.env.PW_CHANNEL === 'chromium' ? {} : { channel: process.env.PW_CHANNEL || 'chrome' }
const browser = await chromium.launch(options)
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  locale: 'zh-CN',
})
const page = await context.newPage()
try {
  await page.goto(origin + '/#/coach/contact')
  await page.getByRole('checkbox', { name: /我已满 18/ }).check()
  await page.getByRole('button', { name: '进入工作区' }).click()
  await page.getByLabel('对话或主页文字').fill('对方说周末想去书店。')
  await page.getByLabel(/我自己的兴趣/).fill('我也喜欢看书。')
  await page.getByRole('checkbox', { name: /我有权使用这些文字/ }).check()
  const generate = page.getByRole('button', { name: '生成三条建议' })
  assert.equal(await generate.isEnabled(), false)
  await page.getByRole('checkbox', { name: /同意本次将这些文字/ }).check()
  const pending = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/coach', {
    timeout: 160000,
  })
  const start = Date.now()
  await generate.click()
  const response = await pending
  const body = await response.json()
  assert.ok(response.ok(), body.error)
  assert.equal(body.mode, 'live')
  assert.equal(body.choices.length, 3)
  assert.ok(body.situation.includes('对方说周末想去书店。'))
  assert.ok(body.situation && body.next && body.choices.every((x) => x.text && x.reason))
  await page.getByRole('heading', { name: '三种回复思路' }).waitFor()
  assert.equal(await page.locator('.reply-option').count(), 3)
  await mkdir('output/playwright', { recursive: true })
  await page.screenshot({ path: 'output/playwright/local-model.png' })
  console.log(
    '真实本机模型 ' +
      state.model +
      ' 返回 3 条候选、理由和下一步。耗时 ' +
      ((Date.now() - start) / 1000).toFixed(1) +
      ' 秒。',
  )
} finally {
  // This context was created specifically for the test and contains no real user material.
  await context.request
    .delete(origin + '/api/workspace', {
      headers: { 'X-Dechi-Action': 'reviewed', Origin: origin },
    })
    .catch(() => {})
  await browser.close()
}
