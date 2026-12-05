import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'

// Optional online integration. Only an artificial color chart is passed to the external editor.
const server = spawn(process.execPath, ['server/local.ts'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATABASE_PATH: ':memory:', AI_API_KEY: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const [line] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) })
  const base = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  browser = await chromium.launch(
    process.env.PW_CHANNEL === 'chromium' ? {} : { channel: process.env.PW_CHANNEL || 'chrome' },
  )
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, locale: 'zh-CN' })
  const page = await ctx.newPage()
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname === 'www.photopea.com')
      console.log(
        '编辑器请求未完成',
        new URL(r.url()).pathname.slice(0, 75),
        r.failure()?.errorText,
      )
  })
  await page.goto(base)
  await page.getByRole('checkbox', { name: /我已满 18/ }).check()
  await page.getByRole('button', { name: '进入工作区' }).click()
  const sample = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 240
    const g = c.getContext('2d')
    g.fillStyle = '#233b41'
    g.fillRect(0, 0, 320, 240)
    g.fillStyle = '#dfce8a'
    g.fillRect(48, 25, 150, 160)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page
    .locator('.bulk-picker input')
    .setInputFiles({
      name: 'test-color-chart.png',
      mimeType: 'image/png',
      buffer: Buffer.from(sample, 'base64'),
    })
  await page.getByText(/已放入 1 张/).waitFor()
  await page.getByRole('button', { name: '编辑清晰正脸照片' }).click()
  await page.getByText('使用 Photopea 深度修图').click()
  const open = page.getByRole('button', { name: '打开 Photopea 编辑器' })
  assert.equal(await open.isEnabled(), false)
  assert.equal(await page.locator('iframe').count(), 0)
  await page.getByRole('checkbox', { name: /同意在外部 Photopea/ }).check()
  await open.click()
  await page.frameLocator('iframe').locator('body').waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: '取回修好的照片' }).waitFor({ timeout: 115000 })
  await mkdir('output/playwright', { recursive: true })
  await page.screenshot({ path: 'output/playwright/photopea-live.png' })
  await page.getByRole('button', { name: '取回修好的照片' }).click()
  await page.locator('iframe').waitFor({ state: 'detached', timeout: 45000 })
  await page.getByRole('button', { name: '用在我的主页' }).click()
  await page.getByRole('img', { name: '主页头像' }).waitFor()
  assert.equal(await page.locator('iframe').count(), 0)
  console.log('通过。用户授权后，Photopea 官网编辑器打开合成色块，回传 JPEG 后成功放回主页。')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
