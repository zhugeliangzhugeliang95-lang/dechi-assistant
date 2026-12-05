// Real integration, opt-in. Uses only fictional text and an isolated, short-lived SQLite store.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
const base = 'http://127.0.0.1:11434/v1'
const model = process.env.OLLAMA_MODEL || 'deepseek-r1:14b'
const child = spawn(process.execPath, ['server/local.ts'], {
  env: {
    ...process.env,
    APP_ORIGIN: '',
    HOST: '127.0.0.1',
    PORT: '0',
    DATABASE_PATH: ':memory:',
    AI_PROVIDER: 'ollama',
    AI_BASE_URL: base,
    AI_MODEL: model,
    AI_API_KEY: 'ollama',
    AI_TIMEOUT_MS: '150000',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  const [line] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(12000) })
  const origin = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  const call = (path, body, cookie = '', method = 'POST') =>
    fetch(origin + '/api/' + path, {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Dechi-Action': 'reviewed' },
      body: body ? JSON.stringify(body) : undefined,
    })
  for (const inputs of [
    [
      '橘猫在晒太阳啊，它是蜷成一团还是伸着懒腰？',
      '我画猫最难的是胡须，一下笔就像刷子。你会怎么画那几根胡须？',
      '我想试试用铅笔轻轻带两笔，你比较喜欢速写还是水彩？',
      '我给这幅速写起名《橘灯》，想把名字写在角落，你觉得和这幅画搭吗？',
      '你还记得我刚才给速写起的名字吗？我想核对一下。',
    ],
    ['你那家书店里卖旧地图吗？我最近在一本旧地图里找到了一张手写车票。'],
  ]) {
    const auth = await call('session', { adult: true })
    const cookie = auth.headers.get('set-cookie').split(';')[0]
    let r = await call('learning/free/start', { scene: 'opener', consent: true }, cookie)
    assert.equal(r.status, 200)
    let { run } = await r.json()
    for (const [index, message] of inputs.entries()) {
      const request = {
        version: run.version,
        command: crypto.randomUUID(),
        message,
        providerConsent: true,
        providerHost: '127.0.0.1:11434',
        providerModel: model,
      }
      r = await call('learning/free/turn', request, cookie)
      const body = await r.json()
      assert.equal(r.status, 200, body.error)
      run = body.run
      const last = run.recent.at(-1)
      assert.equal(last.mine, message)
      assert.equal(run.turns, index + 1)
      assert.ok(last.reply && last.feedback && last.next && run.summary)
      console.log(
        '真实模型 ' +
          model +
          ' · 回合 ' +
          run.turns +
          '\n我：' +
          message +
          '\n虚构联系人：' +
          last.reply +
          '\n教练：' +
          last.feedback,
      )
      if (index === 0)
        assert.match(
          last.reply,
          inputs.length === 1 ? /地图|车票|图册|票根/u : /猫|懒腰|蜷|肚|睡|爪|摊|团|腿/u,
        )
      assert.doesNotMatch(last.reply, /我们书店主要|我是这家书店的老板|欢迎光临本店/u)
      if (index === 4) assert.match(last.reply, /橘灯/u)
      if (index === 1) assert.match(last.reply, /胡须|胡子|铅笔|画|笔|线条|须/u)
    }
    assert.deepEqual(
      (await (await call('learning/free', undefined, cookie, 'GET')).json()).run,
      run,
    )
    assert.equal(
      (await call('learning/free', { version: run.version }, cookie, 'DELETE')).status,
      200,
    )
  }
  const browser = await chromium.launch(
    process.env.PW_CHANNEL === 'chromium' ? {} : { channel: process.env.PW_CHANNEL || 'chrome' },
  )
  try {
    const page = await browser.newPage()
    await page.goto(origin + '/#/learn/free/myPost')
    await page.getByRole('checkbox', { name: /我已满 18/ }).check()
    await page.getByRole('button', { name: '进入工作区' }).click()
    await page.getByLabel(/我愿意带进练习的个人细节/).fill('我给自己烤的第一个面包起名叫小火山。')
    await page.getByRole('button', { name: '同意暂存，开始自由陪练' }).click()
    await page
      .getByLabel('我写的第一句')
      .fill('印象最深的是裂纹冒热气像小火山。你烤面包也会先看裂纹吗？')
    const submit = page.getByRole('button', { name: '让虚构联系人回应' })
    assert.equal(await submit.isEnabled(), false)
    await page.getByRole('checkbox', { name: /同意本轮将这句话/ }).check()
    const response = page.waitForResponse((r) => r.url().endsWith('/learning/free/turn'), {
      timeout: 165000,
    })
    await submit.click()
    const body = await (await response).json()
    assert.ok(body.run, body.error)
    assert.match(body.run.recent[0].reply, /裂纹|裂口|面包|烤|火山/u)
    await page.getByText(body.run.recent[0].reply, { exact: true }).waitFor()
    await page.reload()
    await page.getByText(body.run.recent[0].reply, { exact: true }).waitFor()
    await page.getByRole('button', { name: '结束并清除这段陪练' }).click()
    await page.getByRole('button', { name: '确认结束并清除' }).click()
    await page.getByText('这段自由陪练已清除。').waitFor()
    console.log(
      'Chrome 已实际完成自选素材、逐轮授权、模型回复、刷新续练和清除。虚构联系人：' +
        body.run.recent[0].reply,
    )
  } finally {
    await browser.close()
  }
} finally {
  child.kill()
}
