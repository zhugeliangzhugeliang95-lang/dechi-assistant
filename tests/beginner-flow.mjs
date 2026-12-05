import assert from 'node:assert/strict'

export async function beginnerFlow(browser, origin) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } })
  try {
    const page = await ctx.newPage(),
      btn = (name) => page.getByRole('button', { name, exact: true })
    const go = (route) => page.goto(origin + '/#/' + route)
    await go('learn')
    await page.getByRole('checkbox', { name: /我已满 18/ }).check()
    await btn('进入工作区').click()
    await page.getByRole('link', { name: '开始这一步' }).click()
    await page
      .locator('.bulk-picker input')
      .setInputFiles(['public/reference/coffee.jpg', 'public/reference/window.jpg'])
    await page.getByText(/已放入 2 张/).waitFor()
    const before = await page
      .locator('.photo-board img')
      .evaluateAll((imgs) => imgs.map((i) => i.src))
    const stage = (name) =>
      page.getByRole('navigation', { name: '个人形象步骤' }).getByRole('button', { name })
    await stage(/对外预览/).click()
    await page.getByRole('button', { name: /选一张认得出你的首图.*去补充/ }).click()
    await page.getByText('按用途帮我选实拍', { exact: true }).click()
    for (const [i, role] of ['activity', 'portrait'].entries()) {
      const group = page.getByRole('group', { name: '第 ' + (i + 1) + ' 格', exact: true })
      await group.getByLabel('照片用途').selectOption(role)
      await group.getByLabel('这是近期的自己').check()
      await group.getByLabel('缩小后仍看得清主体').check()
    }
    const sent = page.waitForRequest((r) => r.url().endsWith('/learning/photos'))
    await btn('给我选片建议').click()
    assert.deepEqual(Object.keys((await sent).postDataJSON().candidates[0]).sort(), [
      'clear',
      'recent',
      'role',
      'slot',
    ])
    await btn('采用建议的照片位置').click()
    await page.getByText(/已按建议编排/).waitFor()
    assert.equal(
      await page.locator('.album-tile').nth(0).locator('img').getAttribute('src'),
      before[1],
    )
    assert.equal(
      await page.locator('.album-tile').nth(2).locator('img').getAttribute('src'),
      before[0],
    )
    await stage(/对外预览/).click()
    await page.getByRole('button', { name: /选一张认得出你的首图.*已准备/ }).waitFor()
    await stage(/自我介绍/).click()
    await page.getByLabel('昵称', { exact: true }).fill('小禾')
    await page.getByLabel('我的真实兴趣').fill('手冲')
    await page.getByText('用真实经历写简介', { exact: true }).click()
    await page.getByLabel('我平时在做什么').fill('周末练手冲')
    await btn('问我下一步').click()
    await page.getByText(/回到你写的“周末练手冲”/).waitFor()
    await page.getByLabel('一个只有我会提到的细节').fill('刚磨好的豆子有坚果香')
    await btn('问我下一步').click()
    await btn('用这两句填入简介和可聊细节').click()
    assert.match(await page.getByLabel('一句真实的介绍').inputValue(), /坚果香/)
    assert.match(await page.getByLabel('别人可以从哪件事跟我聊').inputValue(), /坚果香/)
    await stage(/穿搭与发型/).click()
    await page.getByLabel('上衣 / 外套').fill('灰色外套')
    await page.getByLabel('下装', { exact: true }).fill('牛仔裤')
    await stage(/朋友圈编排/).click()
    await page.getByLabel('这次发生了什么').fill('开心')
    async function inspect() {
      await page.getByText('这条朋友圈可以发了吗？', { exact: true }).click()
      await btn('检查这条动态').click()
    }
    await inspect()
    await page.getByText('给这个感受加一个画面', { exact: true }).waitFor()
    await page.getByLabel('这次发生了什么').fill('今天在窗边磨了豆子，闻起来像坚果。')
    await inspect()
    await page.getByText('这条可以放进编排', { exact: true }).waitFor()
    await btn('加入朋友圈编排').click()
    await page.getByLabel('这次发生了什么').fill('今天在窗边磨了豆子，闻起来像坚果。')
    await inspect()
    await page.getByText('这句话已经用在另一条里', { exact: true }).waitFor()
    await page.getByLabel('这次发生了什么').fill('傍晚经过桥边，水面有一小片金色。')
    await btn('加入朋友圈编排').click()
    await stage(/对外预览/).click()
    await btn('保存主页，用我的动态练接话').click()
    await page.getByText(/这个工作区没有可用的真实模型/).waitFor()
    assert.match(page.url(), /#\/learn\/free\/myPost$/)
    await go('learn')
    await page.getByRole('heading', { name: /下一步 · 从一条动态开场/ }).waitFor()
    assert.equal(await page.getByText(/素材已备/).count(), 5)
    await page.getByRole('link', { name: '用真实 AI 自由陪练' }).click()
    await page.getByText(/这个工作区没有可用的真实模型/).waitFor()
    assert.equal(
      await ctx.request
        .get(origin + '/api/status')
        .then((r) => r.json())
        .then((x) => x.mode),
      'demo',
    )
    console.log(
      '通过：从空主页到选首图与活动照、引导生成简介和可聊细节、两条动态去重、保存后进入开场，演示与真实模型入口分开。',
    )
  } finally {
    await ctx.close()
  }
}
