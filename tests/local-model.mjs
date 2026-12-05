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
  await page.locator('.reply-option').first().click()
  await page.getByLabel('改成我的口吻').fill('你说的书店里，有没有特别喜欢的位置？')
  await page.getByRole('checkbox', { name: /我已核对这条回复/ }).check()
  await page.getByRole('button', { name: /我已手动发送/ }).click()
  await page.getByLabel('对话或主页文字').fill('靠窗那一排，下午光线刚刚好。')
  await page.getByRole('checkbox', { name: /这次生成时引用上一轮/ }).check()
  await page.getByRole('checkbox', { name: /我有权使用这些文字/ }).check()
  await page.getByRole('checkbox', { name: /同意本次将这些文字/ }).check()
  const follow = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/coach', {
    timeout: 160000,
  })
  await generate.click()
  const second = await follow
  assert.equal(second.request().postDataJSON().previous.source, '对方说周末想去书店。')
  const continued = await second.json()
  assert.equal(continued.mode, 'live', continued.error)
  assert.equal(continued.choices.length, 3)
  await page.locator('.reply-option').nth(2).waitFor()
  console.log('真实本机模型已完成带上轮原文和手动回复的第二轮生成。')
} finally {
  // This context was created specifically for the test and contains no real user material.
  await context.request
    .delete(origin + '/api/workspace', {
      headers: { 'X-Dechi-Action': 'reviewed', Origin: origin },
    })
    .catch(() => {})
  await browser.close()
}
