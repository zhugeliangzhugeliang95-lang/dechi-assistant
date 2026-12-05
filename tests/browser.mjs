import { beginnerFlow } from './beginner-flow.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { chromium, devices } from 'playwright'
import axe from 'axe-core'
import { unzipSync, strFromU8 } from 'fflate'

async function audit(page, name) {
  await page.evaluate(axe.source)
  const problems = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    })
    return r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))
  })
  assert.deepEqual(problems, [], name + ' automated accessibility checks')
}

// Use a new in-memory workspace on a random port. Tests never read the normal .env or database.
const child = spawn(process.execPath, ['server/local.ts'], {
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: '0',
    DATABASE_PATH: ':memory:',
    AI_API_KEY: '',
    AI_MODEL: '',
    AI_BASE_URL: '',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
const output = 'output/playwright'
try {
  const deadline = AbortSignal.timeout(10000)
  const [line] = await once(child.stdout, 'data', { signal: deadline })
  const origin = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(origin, 'test server URL')
  const options =
    process.env.PW_CHANNEL === 'chromium' ? {} : { channel: process.env.PW_CHANNEL || 'chrome' }
  browser = await chromium.launch(options)
  await beginnerFlow(browser, origin)
  await mkdir(output, { recursive: true })
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await desktop.newPage()
  page.setDefaultTimeout(9000)
  const runtimeErrors = [],
    traffic = []
  page.on('pageerror', (e) => runtimeErrors.push(e.message))
  desktop.on('request', (r) =>
    traffic.push({ url: r.url(), method: r.method(), type: r.headers()['content-type'] ?? '' }),
  )
  const go = async (route) => {
    await page.goto(origin + '/#/' + route)
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const check = (name) => page.getByRole('checkbox', { name })
  await go('')
  await page.getByRole('link', { name: '演示模式' }).waitFor()
  await page.getByRole('img', { name: /摄影作品/ }).evaluate((img) => img.decode())
  await page.screenshot({ path: output + '/desktop.png' })
  await button('全身穿搭').click()
  await page.getByRole('heading', { name: '走动中的穿搭' }).waitFor()
  await button('兴趣现场').click()
  await page.getByRole('heading', { name: '留下正在做的事' }).waitFor()
  await button('看我的预览').click()
  assert.equal(await page.locator('.personal-preview img').count(), 0)
  await audit(page, 'desktop home')
  await page.getByRole('link', { name: '七个平台指南', exact: true }).click()
  await page.getByRole('heading', { name: '认识新人', exact: true }).waitFor()
  assert.equal(await page.locator('.platform-row').count(), 7)
  for (const row of ['微信', '探探', 'Soul', '陌陌', '积目', '小红书', '抖音']) {
    await page.locator('.platform-row').filter({ hasText: row }).click()
    await page.getByRole('heading', { name: row + '指南' }).waitFor()
    await page.getByRole('link', { name: '平台指南', exact: true }).last().click()
  }
  await page.locator('.platform-row').first().click()
  await page.getByRole('link', { name: '分析资料，准备开场' }).click()
  assert.equal(await button('进入工作区').isEnabled(), false)
  await check(/我已满 18/).check()
  await button('进入工作区').click()
  await button('看无字照片').click()
  assert.equal(await page.getByLabel('选择授权照片').count(), 0)
  await check(/已获对方同意，在本机查看/).check()
  await page.getByLabel('选择授权照片').setInputFiles('public/reference/coffee.jpg')
  await page.getByRole('img', { name: /仅供核对的照片/ }).waitFor()
  await page.getByLabel('画面里看得到什么').fill('手正在往咖啡滤杯里倒水。')
  await button('加入待核对的素材').click()
  assert.match(await page.getByLabel('已获授权的原文').inputValue(), /画面记录：手正在/)
  assert.equal(await check(/我已取得对方同意/).isChecked(), false)
  await button('试用虚构素材').click()
  await page
    .getByLabel('已获授权的原文')
    .fill('对方：周末去了书店。\n对方：我的MBTI是 INFP。\n我：我喜欢咖啡。')
  await check(/我已取得对方同意/).check()
  await button('分析这份资料').click()
  await page.getByRole('heading', { name: '选一句作为聊天起点' }).waitFor()
  const selfReport = check(/自述 MBTI/)
  const analysisConsent = check(/我已取得对方同意/)
  const analysisResult = page.getByRole('heading', { name: '选一句作为聊天起点' })
  await selfReport.check()
  await analysisConsent.uncheck()
  await analysisConsent.check()
  await button('分析这份资料').click()
  await analysisResult.waitFor()
  assert.equal(await selfReport.isChecked(), false, '重新授权后应重新选择自述')
  await selfReport.check()
  await button('分析这份资料').click()
  await analysisResult.waitFor()
  assert.equal(await selfReport.isChecked(), false, '每次分析应重新选择自述')
  await page.getByText('留到下次聊', { exact: true }).click()
  assert.equal(await button('保存这句话题').isEnabled(), false)
  await check(/我已获准保存这句/).check()
  await button('保存这句话题').click()
  await page.getByText('这句已存入「已存话题」。').waitFor()
  await selfReport.check()
  await page.screenshot({ path: output + '/analysis.png' })
  await button('从这句准备回复').click()
  assert.equal(await button('初次开场').getAttribute('aria-pressed'), 'true')
  const seed = await page.getByLabel('对话或主页文字').inputValue()
  assert.ok(seed.includes('书店') && seed.includes('INFP') && !seed.includes('咖啡'))
  assert.equal(await check(/我有权使用这些文字/).isChecked(), false)
  await go('analyze/saved')
  await page.reload()
  await button('用这句准备回复').click()
  assert.equal(await page.getByLabel('对话或主页文字').inputValue(), '对方：周末去了书店')
  assert.equal(await check(/我有权使用这些文字/).isChecked(), false)
  await go('coach')
  assert.equal(await page.getByLabel('对话或主页文字').inputValue(), '')
  await go('analyze/saved')
  await button('删除话题').click()
  await button('确认删除话题').click()
  await page.getByRole('heading', { name: '还没有保存的话题' }).waitFor()
  await go('coach/contact')
  await button('填入虚构示例').click()
  await desktop.setOffline(true)
  await page.getByText(/离线阅读中/).waitFor()
  assert.ok((await page.getByLabel('对话或主页文字').inputValue()).includes('书店'))
  await desktop.setOffline(false)
  assert.equal(await button('生成三条建议').isEnabled(), false)
  await check(/我有权使用这些文字/).check()
  await button('生成三条建议').click()
  await page.getByRole('heading', { name: '三种回复思路' }).waitFor()
  assert.equal(await page.locator('.reply-option').count(), 3)
  for (const label of ['可观察的事实', '待确认的推测', '仍然未知', '可能的共同话题'])
    await page.getByRole('heading', { name: label }).waitFor()
  await page.locator('.reply-option').first().click()
  await page.getByLabel('改成我的口吻').fill('想听听你最喜欢书店里的哪个角落。')
  assert.equal(await button('复制这条回复').isEnabled(), false)
  await check(/我已核对这条回复/).check()
  await button('复制这条回复').click()
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    '想听听你最喜欢书店里的哪个角落。',
  )
  await page.screenshot({ path: output + '/coach-review.png' })
  await audit(page, 'coach review')
  await button('我已手动发送，准备下一轮').click()
  await page.getByText('接下来填入对方的新回复').waitFor()
  await page.getByLabel('对话或主页文字').fill('我喜欢靠窗的角落。')
  await check(/我有权使用这些文字/).check()
  assert.equal(await check(/这次生成时引用上一轮/).isChecked(), false)
  const isolated = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/coach')
  await button('生成三条建议').click()
  assert.equal((await isolated).postDataJSON().previous, undefined)
  await page.getByRole('heading', { name: '三种回复思路' }).waitFor()
  await check(/这次生成时引用上一轮/).check()
  assert.equal(await check(/我有权使用这些文字/).isChecked(), false)
  await check(/我有权使用这些文字/).check()
  const roundBody = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/coach')
  await button('生成三条建议').click()
  const next = (await roundBody).postDataJSON()
  assert.equal(next.content, '我喜欢靠窗的角落。')
  assert.equal(next.previous.sent, '想听听你最喜欢书店里的哪个角落。')
  assert.ok(next.previous.source.includes('书店'))
  await page.getByRole('heading', { name: '三种回复思路' }).waitFor()
  console.log('通过：两条首页路径、七个平台、成年确认、四类线索、三种草稿与手动复制。')

  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1100
    c.height = 230
    const g = c.getContext('2d')
    g.fillStyle = 'white'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = 'black'
    g.font = '48px "PingFang SC", sans-serif'
    g.fillText('我最近在学手冲咖啡。', 35, 90)
    g.fillText('test@example.com', 35, 175)
    return c.toDataURL('image/png').split(',')[1]
  })
  const fixture = {
    name: 'synthetic.png',
    mimeType: 'image/png',
    buffer: Buffer.from(image, 'base64'),
  }
  await button('从已授权的截图或文字导入').click()
  await page.getByRole('checkbox', { name: /我有权使用这份素材/ }).waitFor()
  assert.equal(await page.locator('.safe-import input[type=file]').count(), 0)
  assert.equal(traffic.filter((r) => new URL(r.url).pathname.startsWith('/ocr/')).length, 0)
  await check(/我有权使用这份素材/).check()
  const file = page.locator('.safe-import input[type=file]')
  await file.setInputFiles({
    name: 'wrong.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not a PNG'),
  })
  await page.getByRole('alert').filter({ hasText: '格式不符' }).waitFor()
  await file.setInputFiles(fixture)
  const extracted = page.getByLabel('粘贴或校对素材文字')
  await page.waitForFunction(
    () => !!document.querySelector('.safe-import textarea')?.value,
    {},
    { timeout: 100000 },
  )
  assert.ok((await extracted.inputValue()).replace(/\s/g, '').includes('咖啡'))
  assert.ok(!(await extracted.inputValue()).includes('test@example.com'))
  await extracted.fill('周末在学手冲咖啡。邮箱 test@example.com')
  await button('预览脱敏文本').click()
  assert.equal(await button('使用审核后的文字').isEnabled(), false)
  await check(/我已检查并移除/).check()
  await button('使用审核后的文字').click()
  assert.ok(!(await page.getByLabel('对话或主页文字').inputValue()).includes('example.com'))
  assert.equal(await check(/我有权使用这些文字/).isChecked(), false)
  await check(/我有权使用这些文字/).check()
  await button('仅分析话题').click()
  await page.getByRole('heading', { name: '话题线索' }).waitFor()
  assert.ok(
    traffic
      .filter((r) => new URL(r.url).pathname.startsWith('/ocr/'))
      .every((r) => r.method === 'GET'),
  )
  assert.ok(
    traffic.filter((r) => r.method === 'POST').every((r) => r.type.startsWith('application/json')),
  )
  console.log('通过：实际中文截图识别、无效文件、邮箱遮盖、审核回填与重新授权。')

  await page.route('**/api/coach', (route) =>
    route.fulfill({
      status: 502,
      contentType: 'application/json',
      body: JSON.stringify({ error: '测试服务暂时不可用，请重试。' }),
    }),
  )
  await button('生成三条建议').click()
  await page.getByRole('alert').filter({ hasText: '测试服务暂时不可用' }).waitFor()
  assert.ok((await page.getByLabel('对话或主页文字').inputValue()).includes('咖啡'))
  await page.unroute('**/api/coach')
  await button('生成三条建议').click()
  await page.getByRole('heading', { name: '三种回复思路' }).waitFor()
  await go('profile')
  const stage = (pattern) =>
    page.getByRole('navigation', { name: '个人形象步骤' }).getByRole('button', { name: pattern })
  await page
    .locator('.bulk-picker input')
    .setInputFiles(['public/reference/coffee.jpg', 'public/reference/street.jpg'])
  await page.getByText(/已放入 2 张/).waitFor()
  await button('编辑清晰正脸照片').click()
  await page.locator('.cropper-container').waitFor()
  await button('正方形').click()
  await page.getByRole('slider', { name: /亮度/ }).fill('20')
  await button('向左旋转照片').click()
  await button('重置编辑').click()
  assert.equal(await page.getByRole('slider', { name: /亮度/ }).inputValue(), '0')
  await button('人像 4:5').click()
  await page.getByRole('slider', { name: /亮度/ }).fill('8')
  await button('用在我的主页').click()
  await button('并排选首图').click()
  await page.locator('.compare-grid button').last().click()
  await button('编辑清晰正脸照片').click()
  await button('后移一位').click()
  await button('前移一位').click()
  await button('关闭').click()
  await stage(/自我介绍/).click()
  await page.getByLabel('昵称', { exact: true }).fill('排版示例')
  await page.getByText('用真实经历写简介', { exact: true }).click()
  await page.getByLabel('我平时在做什么').fill('周六练手冲')
  await page.getByLabel('一个只有我会提到的细节').fill('最喜欢闻刚磨开的豆子')
  await button('先讲细节').click()
  await button('采用这版简介').click()
  assert.match(await page.getByLabel('一句真实的介绍').inputValue(), /^最喜欢闻/)
  await button('撤销这次替换').click()
  assert.equal(await page.getByLabel('一句真实的介绍').inputValue(), '')
  await page.getByLabel('一句真实的介绍').fill('用实拍作品练习构图，记录日常值得拍下来的瞬间。')
  await page.getByLabel('我的真实兴趣').fill('摄影、手冲')
  await page.getByLabel('别人可以从哪件事跟我聊').fill('最近哪一张照片，让你想多看一眼？')
  await stage(/穿搭与发型/).click()
  await page.getByLabel('场合', { exact: true }).selectOption('周末散步')
  await page.getByLabel('上衣 / 外套').fill('蓝色衬衫')
  await page.getByLabel('下装', { exact: true }).fill('米色长裤')
  await page.getByLabel('选择上衣实拍').setInputFiles('public/reference/street.jpg')
  await page.getByRole('img', { name: '上衣的实拍' }).waitFor()
  await page.getByText('蓝色衬衫 ＋ 米色长裤').waitFor()
  await stage(/朋友圈编排/).click()
  await page.getByText('从一个细节写配文', { exact: true }).click()
  await page.getByLabel('当天发生了什么').fill('在街角拍咖啡摊')
  await page.getByLabel('最想留下的细节').fill('蒸汽在侧光里显出来')
  await button('采用这版配文').click()
  assert.equal(
    await page.getByLabel('这次发生了什么').inputValue(),
    '在街角拍咖啡摊。蒸汽在侧光里显出来。',
  )
  await button('撤销这次替换').click()
  await page
    .getByLabel('这次发生了什么')
    .fill('这组拍摄练习，把走路时的衣服和路上遇见的手冲摊放在一起。')
  await page.getByLabel('从相册添加本条配图').setInputFiles('public/reference/coffee.jpg')
  await page.getByRole('img', { name: '本条实拍 1' }).waitFor()
  await button('配图1').click()
  const initialPicture = await page.getByRole('img', { name: '本条实拍 1' }).getAttribute('src')
  await button('前移配图2').click()
  assert.equal(
    await page.getByRole('img', { name: '本条实拍 2' }).getAttribute('src'),
    initialPicture,
  )
  await stage(/穿搭与发型/).click()
  await button('继续未完成的朋友圈草稿').click()
  await button('保存到本机').click()
  await page.getByText(/已保存到这个浏览器/).waitFor()
  await page.reload()
  await button('继续未完成的朋友圈草稿').click()
  assert.equal(
    await page.getByRole('img', { name: '本条实拍 2' }).getAttribute('src'),
    initialPicture,
  )
  assert.match(await page.getByLabel('这次发生了什么').inputValue(), /手冲摊/)
  await page.getByText('草稿预览', { exact: true }).waitFor()
  assert.deepEqual(
    await page.locator('.personal-feed img').evaluateAll((imgs) => imgs.map((img) => img.src)),
    await page
      .locator('.picture-sequence li img')
      .evaluateAll((imgs) => imgs.map((img) => img.src)),
  )
  await page.locator('.picture-sequence').scrollIntoViewIfNeeded()
  await page.screenshot({ path: output + '/moment-order-desktop.png' })
  await button('加入朋友圈编排').click()
  await page.getByLabel('内容类型').selectOption('兴趣过程')
  await page.getByLabel('这次发生了什么').fill('热气被侧光照到的时候，冲咖啡这件小事也有了形状。')
  await button('配图2').click()
  await button('加入朋友圈编排').click()
  await button('上移动动态2').click()
  assert.match(await page.locator('.moment-row').first().innerText(), /热气/)
  await button('复制动态1配文').click()
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /热气/)
  await go('courses')
  await go('profile')
  await stage(/朋友圈编排/).click()
  assert.equal(await page.locator('.moment-row').count(), 2)
  await button('保存到本机').click()
  await page.getByText(/已保存到这个浏览器/).waitFor()
  await page.reload()
  await stage(/对外预览/).click()
  await page.locator('.studio-editor .view-switch').getByRole('button', { name: '朋友圈' }).click()
  await page.locator('.personal-feed section').nth(1).waitFor()
  assert.equal(await page.locator('.personal-feed section').count(), 2)
  const download = page.waitForEvent('download')
  await button('导出当前预览').click()
  const exported = await download
  assert.equal(exported.suggestedFilename(), '我的朋友圈编排.png')
  const bytes = await readFile(await exported.path())
  assert.equal(bytes.readUInt32BE(0), 0x89504e47)
  assert.ok(bytes.readUInt32BE(20) > 400)
  const kitDownload = page.waitForEvent('download')
  await button('导出发布素材包').click()
  const kit = await kitDownload
  assert.equal(kit.suggestedFilename(), '我的主页与朋友圈素材.zip')
  const parts = unzipSync(await readFile(await kit.path()))
  assert.match(strFromU8(parts['朋友圈/01/配文.txt']), /热气/)
  assert.match(strFromU8(parts['个人主页/简介.txt']), /构图/)
  assert.equal(Buffer.from(parts['朋友圈/01/配图-1.jpg']).readUInt16BE(0), 0xffd8)
  assert.deepEqual(parts['朋友圈/01/配图-1.jpg'], parts['个人主页/02-全身穿搭.jpg'])
  assert.ok(parts['穿搭/上衣.jpg'])
  assert.ok(
    parts['朋友圈/02/配图-2.jpg'],
    'a post can include its own photo outside the profile album',
  )
  assert.deepEqual(parts['朋友圈/02/配图-1.jpg'], parts['个人主页/01-清晰正脸.jpg'])
  assert.deepEqual(
    Buffer.from(parts['朋友圈/02/配图-2.jpg']),
    Buffer.from(initialPicture.split(',')[1], 'base64'),
  )
  await page.screenshot({ path: output + '/studio-review.png' })
  await audit(page, 'profile review')

  // Mix references and independent photos in both a finished post and an unpublished draft.
  await stage(/朋友圈编排/).click()
  await button('编辑动态2').click()
  const firstAlbumPhoto = await page.getByRole('img', { name: '本条实拍 1' }).getAttribute('src')
  await button('配图2').click()
  await button('更新这条动态').click()
  await page.getByLabel('这次发生了什么').fill('未发布草稿的专用标记')
  await button('配图2').click()
  await button('配图1').click()
  await page.getByLabel('从相册添加本条配图').setInputFiles(fixture)
  const draftOnlyPhoto = await page.getByRole('img', { name: '本条实拍 3' }).getAttribute('src')
  await stage(/选片与修图/).click()
  await button('编辑清晰正脸照片').click()
  await button('后移一位').click()
  await button('关闭').click()
  await button('编辑清晰正脸照片').click()
  await button('移除这张').click()
  await stage(/朋友圈编排/).click()
  const ordered = await page
    .locator('.picture-sequence li img')
    .evaluateAll((imgs) => imgs.map((img) => img.src))
  assert.deepEqual(ordered, [firstAlbumPhoto, draftOnlyPhoto])
  await stage(/对外预览/).click()
  const finishedOnly = page.waitForEvent('download')
  await button('导出发布素材包').click()
  const listed = unzipSync(await readFile(await (await finishedOnly).path()))
  assert.deepEqual(
    Buffer.from(listed['朋友圈/02/配图-1.jpg']),
    Buffer.from(firstAlbumPhoto.split(',')[1], 'base64'),
  )
  assert.deepEqual(
    Buffer.from(listed['朋友圈/02/配图-2.jpg']),
    Buffer.from(initialPicture.split(',')[1], 'base64'),
  )
  assert.ok(!listed['朋友圈/02/配图-3.jpg'])
  assert.ok(!Object.keys(listed).some((k) => k.startsWith('朋友圈/03/')))
  assert.ok(
    !Object.entries(listed).some(
      ([k, v]) => k.endsWith('.txt') && strFromU8(v).includes('未发布草稿的专用标记'),
    ),
  )
  assert.ok(
    !Object.values(listed).some((v) =>
      Buffer.from(v).equals(Buffer.from(draftOnlyPhoto.split(',')[1], 'base64')),
    ),
  )
  await button('保存到本机').click()
  await page.getByText(/已保存到这个浏览器/).waitFor()
  await go('analyze/contact')
  await button('从我保存的主页带入兴趣').click()
  await page.getByText('已引用自己主页里的兴趣，可在上方修改。').waitFor()
  assert.equal(await page.getByLabel('我自己的兴趣').inputValue(), '摄影、手冲')
  await go('courses')
  await button('聊天表达').click()
  await page.getByRole('button', { name: '聊天表达', pressed: true }).waitFor()
  assert.equal(await page.locator('.course-tile').count(), 2)
  await page.locator('.course-tile').first().click()
  await button('标记为已完成').click()
  await page.reload()
  await button('已完成 · 撤销标记').waitFor()
  console.log(
    '通过：批量选片、裁切调光、首图比较、衣物实拍、多条动态排序、草稿续编、刷新恢复、PNG 导出、课程及已选兴趣。',
  )

  const secondTab = await desktop.newPage()
  await secondTab.goto(origin + '/#/profile/bio')
  await secondTab.getByLabel('昵称', { exact: true }).fill('另一个草稿')
  await go('profile/bio')
  await page.getByLabel('昵称', { exact: true }).fill('编辑后的昵称')
  await button('保存到本机').click()
  await page.getByText(/已保存到这个浏览器/).waitFor()
  await secondTab.getByRole('button', { name: '保存到本机' }).click()
  await secondTab
    .getByRole('alert')
    .filter({ hasText: /另一个标签页更改/ })
    .waitFor()
  await secondTab.close()
  await go('settings')
  await page.getByLabel('必要背景').fill('双方上次聊过咖啡。')
  await check(/我有权保存/).check()
  await button('保存这条记忆').click()
  await page.locator('.memory-row').waitFor()
  await go('coach')
  const select = page.getByLabel(/本次引用的背景/)
  assert.equal(await select.inputValue(), '')
  await select.selectOption({ label: '双方上次聊过咖啡。' })
  await go('dates')
  await page.getByLabel('活动', { exact: true }).fill('一起看展')
  await page.getByLabel('当地日期与时间').fill('2027-01-09T14:30')
  await page.getByLabel('公共地点').fill('市美术馆')
  await check(/我愿意把这份安排/).check()
  await button('保存安排').click()
  await button('写一段复盘').click()
  await page.getByLabel('我的复盘').fill('我很喜欢一起聊颜色的那一刻。')
  await button('保存我的复盘').click()
  await page.reload()
  await page.getByText('我很喜欢一起聊颜色的那一刻。', { exact: true }).waitFor()
  await button('修改时间地点').click()
  const editPlan = page.locator('.entry form')
  assert.equal(await editPlan.getByLabel('当地日期与时间').inputValue(), '2027-01-09T14:30')
  await editPlan.getByLabel('当地日期与时间').fill('2027-01-10T15:30')
  await editPlan.getByLabel('公共地点').fill('美术馆北门')
  await check(/双方已确认这次变动/).check()
  await button('保存变动').click()
  await page.locator('.entry-meta').getByText('美术馆北门').waitFor()
  await page.getByText('我很喜欢一起聊颜色的那一刻。', { exact: true }).waitFor()
  const ics = page.waitForEvent('download')
  await button('导出到日历').click()
  const event = await readFile(await (await ics).path(), 'utf8')
  assert.ok(event.includes('DTSTART:20270110T073000Z') && event.includes('LOCATION:美术馆北门'))
  assert.ok(!event.includes('一起聊颜色'))
  await go('')
  await page.getByRole('link', { name: /第一次用？按新手路线开始/ }).click()
  await page.getByRole('heading', { name: '准备自己的主页', exact: true }).waitFor()
  await page.getByRole('article').filter({ hasText: '从一条动态开场' }).getByRole('link').click()
  await button('保存进度并开始练习').click()
  const practiceText = page.getByPlaceholder('像发消息一样写。不想发时，可在下方选择行动。')
  await practiceText.fill('你好。')
  await button('试试这句话').click()
  await page.getByRole('heading', { name: '给对方一个可以接的点' }).waitFor()
  assert.equal(await practiceText.inputValue(), '你好。')
  await practiceText.fill('雨天街巷里哪张照片你最喜欢？')
  await button('试试这句话').click()
  await page.getByText(/红色雨棚底下有只猫/).waitFor()
  await page.reload()
  await page.getByText(/红色雨棚底下有只猫/).waitFor()
  await practiceText.fill('躲雨的猫听着好自在。')
  await button('试试这句话').click()
  await page.getByText('我先去开个会，晚点有空再聊。').waitFor()
  await button('结束交流').click()
  await page.getByRole('heading', { name: '这组练习已完成' }).waitFor()
  await page.getByRole('heading', { name: '下次遇到类似情况' }).waitFor()
  await page.getByText(/这一步你调整过/).waitFor()
  await button('再练一次').click()
  await page.getByText('虚构练习 · 第 1 / 3 回合').waitFor()
  await go('profile/bio')
  await page.getByLabel('一句真实的介绍').fill('喜欢音乐')
  await page.getByLabel('我的真实兴趣').fill('音乐')
  await button('检查我的简介').click()
  await page.getByText('先做这一件', { exact: true }).waitFor()
  assert.ok((await page.getByRole('status').allTextContents()).some((x) => x.includes('歌名')))
  await go('coach/contact')
  await page.getByLabel('对话或主页文字').fill('对方：周末逛了一家旧书店。')
  await check(/我有权使用这些文字/).check()
  await page.getByText('自己先写一句，请教练看看', { exact: true }).click()
  await page.getByLabel('我想手动发的话').fill('你好。')
  await button('检查我的草稿').click()
  await page.getByRole('heading', { name: '给对方一个可以接的点' }).waitFor()
  await page.getByLabel('我想手动发的话').fill('旧书店里哪本书让你多看了两眼？')
  await button('检查我的草稿').click()
  await button('我已核对，复制自己的草稿').click()
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    '旧书店里哪本书让你多看了两眼？',
  )
  await button('我已手动发出这句，准备下一轮').click()
  assert.equal(await page.getByLabel('对话或主页文字').inputValue(), '')
  assert.equal(await check(/这次生成时引用上一轮/).isChecked(), false)
  await page.getByLabel('现在的对话状态').selectOption('silent')
  await check(/我有权使用这些文字/).check()
  await button('查看这一步怎么做').click()
  await page.getByText('目前还没有收到新回复。', { exact: true }).waitFor()
  assert.equal(await page.locator('.reply-option').count(), 0)
  console.log(
    '通过：从首页打开新手路线，简介反馈、独立草稿审核和复制、书店三回合、刷新续练、重练与未回复分流。',
  )
  await go('settings')
  await page.locator('.memory-row').getByRole('button', { name: '删除', exact: true }).click()
  await button('确认删除').click()
  await page.getByText('当前没有已保存的背景。').waitFor()
  await button('清除全部数据').click()
  await button('确认清除全部数据').click()
  await page.getByText('已清除这个工作区的数据及本机课程进度。').waitFor()
  assert.ok(!(await page.evaluate(() => localStorage.getItem('dechi.learning.v1'))))
  assert.equal(await page.evaluate(() => localStorage.getItem('dechi.own-profile.v1')), null)
  const erased = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('dechi-personal-studio')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result,
            q = db.transaction('profiles').objectStore('profiles').count()
          q.onsuccess = () => {
            resolve(q.result)
            db.close()
          }
          q.onerror = () => reject(q.error)
        }
      }),
  )
  assert.equal(erased, 0)

  assert.equal((await (await desktop.request.get(origin + '/api/status')).json()).adult, false)
  assert.equal((await desktop.request.get(origin + '/api/dates')).status(), 401)
  console.log('通过：按条授权记忆、默认不引用、约会复盘跨刷新、单条删除与清空工作区。')

  await go('')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const cachesUsed = await page.evaluate(async () => {
    const list = []
    for (const k of await caches.keys()) {
      const c = await caches.open(k)
      list.push(...(await c.keys()).map((r) => new URL(r.url).pathname))
    }
    return list
  })
  assert.ok(cachesUsed.includes('/'))
  assert.ok(!cachesUsed.some((x) => x.startsWith('/api/') || x.startsWith('/ocr/')))
  const pwa = await (await desktop.request.get(origin + '/manifest.webmanifest')).json()
  assert.ok(pwa.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'))
  await desktop.setOffline(true)
  await page.reload()
  await page.getByText(/离线阅读中/).waitFor()
  await page.getByRole('link', { name: '全部课程' }).click()
  await page.locator('.course-tile').first().click()
  await page.getByRole('heading', { name: '做个小练习' }).waitFor()
  await desktop.setOffline(false)
  await desktop.close()
  assert.deepEqual(runtimeErrors, [])
  assert.ok(
    traffic.every(
      (r) => r.url.startsWith(origin) || r.url.startsWith('blob:') || r.url.startsWith('data:'),
    ),
  )
  console.log('通过：离线刷新与课程阅读、缓存排除私密 API、应用图标、同源流量。')

  for (const width of [320, 360, 393, 430, 768, 1024]) {
    const mobile = await browser.newContext({
      ...devices['Pixel 7'],
      viewport: { width, height: 850 },
      locale: 'zh-CN',
    })
    const m = await mobile.newPage()
    await m.goto(origin)
    await m.getByRole('link', { name: '演示模式' }).waitFor()
    assert.ok(
      await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow ' + width,
    )
    if (width === 393) {
      await m.screenshot({ path: output + '/android-mobile.png' })
      await audit(m, 'mobile home')
      await m.getByRole('button', { name: '打开导航菜单' }).click()
      await m.getByRole('dialog').getByRole('link', { name: '平台指南' }).click()
      await m.locator('.platform-row').first().click()
      await m.getByRole('link', { name: '分析资料，准备开场' }).click()
      await m.getByRole('checkbox', { name: /我已满 18/ }).check()
      await m.getByRole('button', { name: '进入工作区' }).click()
      await m.getByRole('button', { name: '试用虚构素材' }).click()
      await m.getByRole('checkbox', { name: /我已取得对方同意/ }).check()
      await m.getByRole('button', { name: '分析这份资料' }).click()
      await m.getByRole('button', { name: '从这句准备回复' }).click()
      await m.getByLabel('对话或主页文字').focus()
      assert.equal(await m.locator('.bottom-nav').isVisible(), false)
      assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await m.getByRole('button', { name: '填入虚构示例' }).click()
      await m.getByRole('checkbox', { name: /我有权使用这些文字/ }).check()
      await m.getByRole('button', { name: '生成三条建议' }).click()
      await m.getByRole('heading', { name: '三种回复思路' }).waitFor()
      await m.screenshot({ path: output + '/android-coach.png' })
      await m.goto(origin + '/#/profile')
      await m.getByText('从相册选一组实拍').waitFor()
      await m.screenshot({ path: output + '/mobile-studio.png' })
      assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await audit(m, 'mobile photo workspace')
      await m.goto(origin + '/#/profile/moments')
      await m
        .getByLabel('从相册添加本条配图')
        .setInputFiles(['public/reference/street.jpg', 'public/reference/coffee.jpg'])
      const controls = m.locator('.picture-sequence')
      await controls.getByRole('img', { name: '本条实拍 2' }).waitFor()
      await controls.getByRole('button', { name: '前移配图2' }).click()
      await controls.scrollIntoViewIfNeeded()
      await m.screenshot({ path: output + '/moment-order-mobile.png' })
      assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await audit(m, 'mobile photo order')
      await m.getByRole('button', { name: '加入朋友圈编排' }).click()
      await m.getByText('照片动态', { exact: true }).waitFor()
      await m.getByRole('button', { name: '保存到本机' }).click()
      await m.getByText(/已保存到这个浏览器/).waitFor()
      // Recreate the previous release's IndexedDB representation in this disposable browser.
      await m.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const opening = indexedDB.open('dechi-personal-studio')
            opening.onerror = () => reject(opening.error)
            opening.onsuccess = () => {
              const db = opening.result,
                tx = db.transaction('profiles', 'readwrite')
              const records = tx.objectStore('profiles'),
                reading = records.get('active')
              reading.onsuccess = () => {
                const old = reading.result,
                  [moment] = old.profile.moments
                moment.images = []
                moment.attachments = moment.pictures
                delete moment.pictures
                records.put(old, 'active')
              }
              tx.oncomplete = () => {
                db.close()
                resolve()
              }
              tx.onerror = () => reject(tx.error)
            }
          }),
      )
      await m.reload()
      await m.getByRole('button', { name: '编辑动态1', exact: true }).click()
      assert.equal(await controls.locator('li').count(), 2)
      await m.getByLabel('这次发生了什么').fill('旧草稿继续写')
      await m.getByRole('button', { name: '更新这条动态' }).click()
      await m.getByRole('button', { name: '保存到本机' }).click()
      await m.getByText(/已保存到这个浏览器/).waitFor()
      await m.reload()
      await m.locator('.moment-row').getByText('旧草稿继续写').waitFor()
    }
    await mobile.close()
  }
  console.log('通过：320–1024 像素视口、Pixel 7 触屏模拟、移动导航和输入焦点。')
} finally {
  if (browser) await browser.close()
  child.kill('SIGTERM')
}
