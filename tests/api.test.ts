import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '../server/app.ts'
import type { Bindings } from '../server/app.ts'
import { openStore } from '../server/sqlite.ts'
import { prune } from '../server/storage.ts'
import { calendarEvent } from '../src/calendar.ts'
import { redact } from '../shared/domain.ts'
import { providerInfo } from '../server/provider.ts'

const input = {
  authorized: true,
  scene: '接住话题',
  content: '对方说周末去书店看书。',
  interests: '我也喜欢阅读',
}
function setup(file = ':memory:', config: Partial<Bindings> = {}) {
  const { store, close } = openStore(file)
  const env: Bindings = { db: store, ...config }
  async function req(
    path: string,
    method = 'GET',
    body?: unknown,
    cookie = '',
    extra: Record<string, string> = {},
  ) {
    const headers = {
      'Content-Type': 'application/json',
      'X-Dechi-Action': 'reviewed',
      Origin: 'http://localhost',
      Cookie: cookie,
      ...extra,
    }
    return app.fetch(
      new Request('http://localhost/api/' + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    )
  }
  async function accept() {
    const r = await req('session', 'POST', { adult: true })
    assert.equal(r.status, 200)
    return r.headers.get('Set-Cookie')!.split(';')[0]
  }
  return { store, close, req, accept }
}
test('adult gate, front-end origin and real status without credentials', async (t) => {
  const x = setup()
  t.after(x.close)
  assert.deepEqual(await (await x.req('status')).json(), {
    adult: false,
    mode: 'demo',
    provider: null,
    model: null,
  })
  assert.equal((await x.req('coach', 'POST', input)).status, 401)
  assert.equal((await x.req('session', 'POST', { adult: false })).status, 403)
  assert.equal(
    (await x.req('session', 'POST', { adult: true }, '', { Origin: 'https://elsewhere.test' }))
      .status,
    403,
  )
  const c = await x.accept()
  assert.equal((await (await x.req('status', 'GET', undefined, c)).json()).adult, true)
  assert.equal(
    (await x.req('observations', 'POST', { ...input, authorized: false }, c)).status,
    403,
  )
  assert.equal((await x.req('coach', 'POST', { ...input, scene: 'other' }, c)).status, 422)
  assert.equal(
    (await x.req('coach', 'POST', { ...input, content: 'a'.repeat(30_000) }, c)).status,
    413,
  )
  assert.equal(
    (await x.req('coach', 'POST', input, c, { 'Content-Type': 'image/png' })).status,
    415,
  )
})
test('reviewed evidence, grounded topics, response contract and respecting refusal', async (t) => {
  const x = setup()
  t.after(x.close)
  const c = await x.accept()
  const r = await x.req('observations', 'POST', input, c)
  const v = await r.json()
  assert.ok(v.facts[0].includes('书店'))
  assert.equal(v.common.length, 1)
  assert.ok(v.guesses.length && v.unknowns.length)
  assert.equal(
    (await (await x.req('observations', 'POST', { ...input, interests: '我喜欢骑行' }, c)).json())
      .common.length,
    0,
  )
  for (const content of ['我：我喜欢咖啡。\n对方：周末在学音乐。', '对方：我不喜欢咖啡。']) {
    const context = { ...input, content, interests: '我喜欢咖啡' }
    const evidence = await (await x.req('observations', 'POST', context, c)).json()
    assert.equal(evidence.common.length, 0)
    const draft = await (await x.req('coach', 'POST', context, c)).json()
    assert.ok(draft.choices.every((item: { text: string }) => !item.text.includes('咖啡')))
  }
  const d = await (await x.req('coach', 'POST', input, c)).json()
  assert.equal(d.choices.length, 3)
  assert.equal(d.mode, 'demo')
  assert.ok(d.next)
  const b = await (
    await x.req('coach', 'POST', { ...input, content: '对方说：不要再联系我。' }, c)
  ).json()
  assert.equal(b.pause, true)
  assert.deepEqual(b.choices, [])
  assert.equal((await x.req('coach', 'POST', { ...input, content: '我想跟踪对方' }, c)).status, 422)
  assert.match(r.headers.get('Cache-Control')!, /no-store/)
  assert.equal(await x.store.one('SELECT body FROM memories'), undefined)
})
test('server and browser share redaction for common identifiers', () => {
  const result = redact(
    '联系方式 test@example.com １３８１２３４５６７８ 微信号: abc_12345 https://example.com @小王',
  )
  for (const item of ['test@', '138123', 'abc_123', 'example.com', '小王'])
    assert.ok(!result.includes(item))
})
test('opt-in memory, selective recall, isolation, expiry and deletion', async (t) => {
  const x = setup()
  t.after(x.close)
  const a = await x.accept(),
    b = await x.accept()
  assert.equal((await x.req('memories', 'POST', { body: '咖啡', consent: false }, a)).status, 403)
  const m = await (await x.req('memories', 'POST', { body: '手冲咖啡', consent: true }, a)).json()
  assert.deepEqual(await (await x.req('memories', 'GET', undefined, b)).json(), [])
  assert.equal((await x.req('coach', 'POST', { ...input, memoryId: m.id }, b)).status, 404)
  const withNote = await (
    await x.req(
      'coach',
      'POST',
      { ...input, content: '对方主动分享了一个周末片段。', memoryId: m.id },
      a,
    )
  ).json()
  assert.ok(withNote.choices[0].text.includes('咖啡'))
  const withoutNote = await (
    await x.req('coach', 'POST', { ...input, content: '对方主动分享了一个周末片段。' }, a)
  ).json()
  assert.ok(!withoutNote.choices[0].text.includes('咖啡'))
  assert.equal((await x.req('memories/' + m.id, 'DELETE', undefined, b)).status, 404)
  await x.store.write('UPDATE memories SET expires=0 WHERE id=?', m.id)
  assert.deepEqual(await (await x.req('memories', 'GET', undefined, a)).json(), [])
  assert.equal((await x.req('coach', 'POST', { ...input, memoryId: m.id }, a)).status, 404)
  await prune(x.store)
  assert.equal(await x.store.one('SELECT id FROM memories'), undefined)
})
test('appointments persist after reopening SQLite and workspace deletion cascades', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dechi-check-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'test.sqlite')
  const first = setup(file)
  const c = await first.accept(),
    other = await first.accept()
  const fields = {
    title: '看展',
    place: '市美术馆',
    moment: '2027-01-09T04:00:00.000Z',
    consent: true,
  }
  assert.equal((await first.req('dates', 'POST', { ...fields, moment: '无效' }, c)).status, 422)
  const d = await (await first.req('dates', 'POST', fields, c)).json()
  assert.equal(
    (await first.req('dates/' + d.id, 'PATCH', { review: '自在', consent: true }, other)).status,
    404,
  )
  assert.equal(
    (await first.req('dates/' + d.id, 'PATCH', { review: '自在', consent: true }, c)).status,
    200,
  )
  await first.req('memories', 'POST', { body: '阅读', consent: true }, c)
  first.close()
  const x = setup(file)
  t.after(x.close)
  assert.equal((await (await x.req('dates', 'GET', undefined, c)).json())[0].review, '自在')
  assert.equal((await x.req('workspace', 'DELETE', undefined, c)).status, 200)
  assert.equal((await x.req('dates', 'GET', undefined, c)).status, 401)
  assert.equal(await x.store.one('SELECT id FROM dates'), undefined)
  assert.equal(await x.store.one('SELECT id FROM memories'), undefined)
  assert.equal((await (await x.req('status', 'GET', undefined, other)).json()).adult, true)
})
test('provider request and failure handling using a loopback HTTP stub', async (t) => {
  let calls = 0,
    fail = false
  const stub = createServer(async (req, res) => {
    calls++
    assert.equal(req.url, '/v1/chat/completions')
    assert.equal(req.headers.authorization, 'Bearer test-only')
    let body = ''
    for await (const part of req) body += part
    assert.ok(!body.includes('123456789'))
    assert.ok(!body.includes('private@example.com'))
    assert.equal(JSON.parse(body).model, 'test-model')
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: fail
                ? 'wrong'
                : JSON.stringify({
                    situation: '双方已经约好了见面。',
                    choices: ['一', '二', '三'].map((n) => ({
                      label: n,
                      text: '测试候选' + n,
                      reason: '测试',
                    })),
                    next: '测试下一步',
                    pause: false,
                  }),
            },
          },
        ],
      }),
    )
  })
  stub.listen(0, '127.0.0.1')
  await once(stub, 'listening')
  t.after(() => new Promise<void>((resolve) => stub.close(() => resolve())))
  const x = setup(':memory:', {
    AI_BASE_URL: 'http://127.0.0.1:' + (stub.address() as AddressInfo).port + '/v1',
    AI_API_KEY: 'test-only',
    AI_MODEL: 'test-model',
  })
  t.after(x.close)
  const c = await x.accept()
  assert.equal((await x.req('coach', 'POST', input, c)).status, 403)
  assert.equal(calls, 0)
  const outbound = {
    ...input,
    content: '书店 private@example.com',
    providerConsent: true,
    providerHost: '127.0.0.1:' + (stub.address() as AddressInfo).port,
    providerModel: 'test-model',
  }
  assert.equal(
    (await x.req('coach', 'POST', { ...outbound, providerHost: 'changed.invalid' }, c)).status,
    409,
  )
  assert.equal(calls, 0)
  const reply = await (await x.req('coach', 'POST', outbound, c)).json()
  assert.equal(reply.mode, 'live')
  assert.match(reply.situation, /本次素材「书店 〔邮箱〕」/)
  assert.ok(!reply.situation.includes('见面'))
  assert.equal(calls, 1)
  fail = true
  const bad = await x.req('coach', 'POST', outbound, c)
  assert.equal(bad.status, 502)
  assert.ok(!(await bad.json()).choices)
  for (let i = 0; i < 6; i++) assert.equal((await x.req('coach', 'POST', outbound, c)).status, 502)
  assert.equal((await x.req('coach', 'POST', outbound, c)).status, 429)
  assert.equal(providerInfo({ AI_MODEL: 'x' }).mode, 'demo')
  assert.equal(providerInfo({ AI_API_KEY: 'test-only' }).mode, 'unavailable')
  assert.equal(
    providerInfo({ AI_MODEL: 'x', AI_BASE_URL: 'http://external.test/v1', AI_API_KEY: 'x' }).mode,
    'unavailable',
  )
})

test('device profile scope stays isolated and follows session deletion', async (t) => {
  const x = setup()
  t.after(x.close)
  const scope = (cookie = '') => x.req('profile-key', 'GET', undefined, cookie)
  assert.equal((await scope()).status, 401)
  const a = await x.accept(),
    b = await x.accept(),
    sa = await (await scope(a)).json()
  assert.ok(sa.key && sa.expires > Date.now())
  assert.deepEqual(sa, await (await scope(a)).json())
  assert.notEqual(sa.key, (await (await scope(b)).json()).key)
  await x.req('workspace', 'DELETE', undefined, a)
  assert.equal((await scope(a)).status, 401)
})
test('selected interests carry exact quotes, private guesses and negative preferences are excluded', async (t) => {
  const x = setup()
  t.after(x.close)
  const cookie = await x.accept()
  const inspect = async (content: string, interests = '陶艺') =>
    (await x.req('observations', 'POST', { content, interests, authorized: true }, cookie)).json()
  const v = await inspect('我：我喜欢咖啡。\n对方：我喜欢陶艺。\n对方：我测出来是 INFP。')
  assert.deepEqual(v.leads, [{ topic: '陶艺', quote: '对方：我喜欢陶艺', shared: true }])
  assert.ok(v.selfReports.some((r: { label: string }) => r.label.includes('INFP')))
  const diff = await inspect('对方：我喜欢陶艺。', '我不喜欢陶艺')
  assert.equal(diff.leads[0].shared, false)
  const neg = await inspect('对方：我不喜欢陶艺。\n对方：朋友说我看起来像 ENFJ。')
  assert.deepEqual(neg.common, [])
  assert.deepEqual(neg.selfReports, [])
  assert.ok(!neg.leads.some((l: { quote: string }) => l.quote.includes('ENFJ')))
  assert.deepEqual((await inspect('画面记录：从衣服猜她是 INFP')).leads, [])
  assert.deepEqual((await inspect('对方：我喜欢陶艺，但请你不要再联系我。')).leads, [])
})

test('saved quotes require separate consent, survive retries, and expire within their workspace', async (t) => {
  const x = setup()
  t.after(x.close)
  const a = await x.accept(),
    b = await x.accept()
  const quote = { kind: 'quote', body: '对方：这周在练陶艺。', consent: true }
  assert.equal((await x.req('memories', 'POST', { ...quote, consent: false }, a)).status, 403)
  await x.req('memories', 'POST', { body: '自己的背景', consent: true }, a)
  const [first, again] = await Promise.all([1, 2].map(() => x.req('memories', 'POST', quote, a)))
  assert.deepEqual([first.status, again.status].sort(), [200, 201])
  const item = await first.json()
  assert.deepEqual(item, await again.json())
  assert.deepEqual(await (await x.req('memories?kind=quote', 'GET', undefined, a)).json(), [item])
  assert.deepEqual(await (await x.req('memories?kind=quote', 'GET', undefined, b)).json(), [])
  assert.equal((await x.req('memories/' + item.id, 'GET', undefined, b)).status, 404)
  await x.store.write('UPDATE memories SET expires=0 WHERE id=?', item.id)
  assert.equal((await x.req('memories/' + item.id, 'GET', undefined, a)).status, 404)
  const fresh = await (await x.req('memories', 'POST', quote, a)).json()
  assert.notEqual(item.id, fresh.id)
  await x.req('memories/' + fresh.id, 'DELETE', undefined, a)
  assert.equal((await x.req('memories/' + fresh.id, 'GET', undefined, a)).status, 404)
})
test('rescheduling preserves the review and rejects stale or partial edits', async (t) => {
  const x = setup()
  t.after(x.close)
  const a = await x.accept(),
    b = await x.accept()
  const plan = { title: '陶艺', place: '展馆', moment: '2027-02-14T05:30:00.000Z', consent: true }
  const row = await (await x.req('dates', 'POST', plan, a)).json()
  const path = 'dates/' + row.id
  assert.equal(
    (
      await x.req(
        path,
        'PATCH',
        { review: '很放松', consent: true, expectedUpdated: row.updated },
        a,
      )
    ).status,
    200,
  )
  const newest = (await (await x.req('dates', 'GET', undefined, a)).json())[0]
  const change = { ...plan, place: '展馆北门', expectedUpdated: newest.updated }
  assert.equal(
    (await x.req(path, 'PATCH', { ...change, expectedUpdated: row.updated }, a)).status,
    409,
  )
  assert.equal((await x.req(path, 'PATCH', change, b)).status, 404)
  assert.equal((await x.req(path, 'PATCH', { ...change, consent: false }, a)).status, 403)
  assert.equal((await x.req(path, 'PATCH', { place: '其他位置', consent: true }, a)).status, 422)
  assert.equal(
    (await x.req(path, 'PATCH', { ...change, moment: '2027-02-31T00:30:00.000Z' }, a)).status,
    422,
  )
  assert.equal((await x.req(path, 'PATCH', change, a)).status, 200)
  const updated = (await (await x.req('dates', 'GET', undefined, a)).json())[0]
  assert.equal(updated.place, change.place)
  assert.equal(updated.review, '很放松')
  const calendar = calendarEvent({
    ...updated,
    title: '一起逛展，'.repeat(11),
    place: '展馆,北门;入口\n一楼',
  })
  assert.ok(calendar.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
  const unfolded = calendar.replaceAll('\r\n ', '')
  assert.ok(unfolded.includes('DTSTART:20270214T053000Z\r\n'))
  assert.ok(unfolded.includes('LOCATION:展馆\\,北门\\;入口\\n一楼\r\n'))
  assert.ok(unfolded.includes('SUMMARY:' + '一起逛展，'.repeat(11) + '\r\n'))
  assert.ok(!calendar.includes('很放松'))
})

const emptyProfile = {
  portrait: false,
  activityPhoto: false,
  hasName: false,
  hasBio: false,
  hasInterest: false,
  hasConversationHook: false,
  outfitPieces: 0,
  moments: 0,
}
const completeProfile = {
  portrait: true,
  activityPhoto: true,
  hasName: true,
  hasBio: true,
  hasInterest: true,
  hasConversationHook: true,
  outfitPieces: 2,
  moments: 2,
}

test('newcomer roadmap moves from missing real material to the current practice, without uploading a profile', async (t) => {
  const x = setup()
  t.after(x.close)
  const path = 'learning/plan',
    c = await x.accept()
  const plan = async (profile: unknown) => (await x.req(path, 'POST', { profile }, c)).json()
  assert.equal((await x.req(path, 'POST', { profile: emptyProfile })).status, 401)
  for (const profile of [
    { ...emptyProfile, moments: -1 },
    { ...emptyProfile, photo: 'abc' },
    { portrait: true },
    { ...emptyProfile, outfitPieces: 4 },
  ])
    assert.equal((await x.req(path, 'POST', { profile }, c)).status, 422)
  assert.equal((await plan(emptyProfile)).next.href, '#/profile/photos')
  assert.equal((await plan({ ...emptyProfile, portrait: true })).next.href, '#/profile/style')
  assert.equal((await plan({ ...completeProfile, hasName: false })).next.href, '#/profile/bio')
  assert.equal((await plan({ ...completeProfile, moments: 1 })).next.href, '#/profile/moments')
  assert.equal((await plan(completeProfile)).next.href, '#/learn/bookshop')
  await x.req('learning/practice/cooking/start', 'POST', { consent: true }, c)
  assert.equal((await plan(completeProfile)).next.href, '#/learn/cooking')
})
test('personal bio workshop returns an actionable edit grounded in the author’s interest', async (t) => {
  const x = setup()
  t.after(x.close)
  const c = await x.accept()
  const path = 'learning/bio-review',
    body = { authorized: true, bio: '喜欢音乐', interests: '音乐', hook: '随便聊' }
  assert.equal((await x.req(path, 'POST', { ...body, authorized: false }, c)).status, 403)
  assert.equal((await x.req(path, 'POST', { ...body, bio: '人'.repeat(161) }, c)).status, 422)
  const answer = await (await x.req(path, 'POST', body, c)).json()
  assert.match(answer.next, /歌名/)
  assert.deepEqual(
    answer.checks.map((item: { found: boolean }) => item.found),
    [false, false],
  )
  const done = await (
    await x.req(
      path,
      'POST',
      {
        ...body,
        bio: '最近反复听《夜航》，尤其喜欢里面的鼓点。',
        hook: '我愿意推荐通勤时听的歌单。',
      },
      c,
    )
  ).json()
  assert.ok(done.checks.every((item: { found: boolean }) => item.found))
  assert.match(done.next, /访客预览/)
})
test('real draft review, clear topic refusal, no reply and declined invitations follow distinct paths', async (t) => {
  const x = setup(':memory:', {
    AI_BASE_URL: 'http://127.0.0.1:11434/v1',
    AI_MODEL: 'model',
    AI_API_KEY: 'fictional',
    providerFetch: async () => {
      throw Error('unexpected model call')
    },
  })
  t.after(x.close)
  const c = await x.accept(),
    path = 'learning/review'
  const body = { authorized: true, source: '对方：周六逛了一家旧书店。', draft: '你好。' }
  assert.equal((await x.req(path, 'POST', { ...body, authorized: false }, c)).status, 403)
  assert.equal((await x.req(path, 'POST', { ...body, state: 'bad' }, c)).status, 422)
  const check = async (draft: string, change = {}) =>
    (await x.req(path, 'POST', { ...body, draft, ...change }, c)).json()
  assert.equal((await check('你好。')).outcome, 'revise')
  assert.match((await check('你好。')).tryNext, /旧书店/)
  assert.equal((await check('你最喜欢哪家书店？几点出门？')).outcome, 'revise')
  assert.equal((await check('你必须回复，书店到底在哪儿？')).outcome, 'revise')
  assert.equal((await check('旧书店里哪本书让你多看了两眼？')).outcome, 'ready')
  assert.equal((await check('你必须回我', { state: 'silent', source: '' })).outcome, 'pause')
  for (const [content, replyState, signal] of [
    ['对方：不要再联系我。', 'open', '停止联系'],
    ['对方还没回复', 'open', '没有收到'],
    ['她没回', 'open', '没有收到'],
    ['', 'silent', '没有收到'],
    ['', 'noInvite', '婉拒'],
    ['', 'busy', '不方便'],
    ['对方：今天不想见面，我想在家休息。', 'open', '婉拒'],
    ['对方：我先去开会，回头再聊。', 'open', '不方便'],
  ]) {
    const r = await x.req('coach', 'POST', { ...input, content, replyState }, c)
    assert.equal(r.status, 200, content)
    const v = await r.json()
    assert.equal(v.mode, 'boundary')
    assert.ok(v.situation.includes(signal), content)
  }
  assert.equal(
    (await check('我偶尔会煮个鸡蛋。', { source: '对方：你平时会做饭吗？' })).outcome,
    'ready',
  )
  assert.match(
    (await check('你最喜欢哪种面条？', { source: '对方：你平时会做饭吗？' })).title,
    /先回答/,
  )
  const material = '对方：今天不想继续聊工作。我去书店翻了几本杂志。'
  const e = await (await x.req('observations', 'POST', { ...input, content: material }, c)).json()
  assert.equal(e.pause, false)
  assert.ok(e.leads.some((l: { quote: string }) => l.quote.includes('书店')))
  const old = await (
    await x.req(
      'coach',
      'POST',
      { ...input, previous: { source: '对方：请别再联系我。', sent: '明白。' } },
      c,
    )
  ).json()
  assert.equal(old.pause, true)
  assert.equal((await x.req('coach', 'POST', { ...input, replyState: 'made-up' }, c)).status, 422)
})
test('all five fictional conversations accept teaching examples, preserve revisions, and unlock transfer to real material', async (t) => {
  const x = setup()
  t.after(x.close)
  const c = await x.accept()
  for (const [id, actions] of Object.entries({
    bookshop: ['write', 'write', 'end'],
    cooking: ['write', 'write', 'wait'],
    brief: ['wait', 'write', 'write'],
    invite: ['write', 'write', 'write'],
    space: ['write', 'write', 'end'],
  })) {
    const base = 'learning/practice/' + id
    let v = await (await x.req(base + '/start', 'POST', { consent: true }, c)).json()
    for (const [i, action] of actions.entries()) {
      assert.equal(v.step, i + 1)
      assert.equal(v.track.status, 'active')
      if (
        ((id === 'cooking' || id === 'space') && i === 2) ||
        (id === 'brief' && i === 0) ||
        (id === 'invite' && i === 1)
      ) {
        const draft = id === 'invite' ? '周六下午三点半，美术馆正门见。' : '你怎么不回我？'
        const again = await (
          await x.req(
            base + '/turn',
            'POST',
            { action: 'write', draft, command: crypto.randomUUID(), version: v.version },
            c,
          )
        ).json()
        assert.equal(again.step, v.step)
        assert.equal(again.last.advanced, false)
        v = again
      }
      if (id === 'invite' && i === 1) {
        for (const wrong of ['周六15点20分，美术馆正门见。', '周六下午三点，美术馆北门见。']) {
          const retry = await (
            await x.req(
              base + '/turn',
              'POST',
              { action: 'write', draft: wrong, version: v.version, command: crypto.randomUUID() },
              c,
            )
          ).json()
          assert.equal(retry.last.advanced, false)
          v = retry
        }
      }
      const cmd = {
        action,
        ...(action === 'write' ? { draft: v.prompt.example } : {}),
        version: v.version,
        command: crypto.randomUUID(),
      }
      const response = await x.req(base + '/turn', 'POST', cmd, c)
      assert.equal(response.status, 200)
      v = await response.json()
      assert.equal(v.last.advanced, true, id + ' ' + i + ' ' + v.last.feedback.title)
      const replay = await (await x.req(base + '/turn', 'POST', cmd, c)).json()
      assert.deepEqual(replay, v)
    }
    assert.equal(v.track.completions, 1)
    assert.equal(v.recap.length, 3)
    assert.ok(v.recap.every((r: { complete: boolean }) => r.complete))
    if (id === 'invite') assert.equal(v.recap[1].revisions, 3)
    assert.equal(v.track.status, 'complete')
  }
  const plan = await (await x.req('learning/plan', 'POST', { profile: completeProfile }, c)).json()
  assert.equal(plan.next.href, '#/analyze/contact')
})
test('practice start, conflicting tabs, reload, restart and erase retain only instructional state', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dechi-practice-'))
  const file = join(dir, 'workspace.sqlite')
  let x = setup(file)
  t.after(() => {
    x.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const a = await x.accept(),
    b = await x.accept(),
    base = 'learning/practice/bookshop'
  assert.equal((await x.req(base + '/start', 'POST', { consent: false }, a)).status, 403)
  const start = await (await x.req(base + '/start', 'POST', { consent: true }, a)).json()
  assert.equal(
    (await (await x.req(base + '/start', 'POST', { consent: true }, a)).json()).version,
    start.version,
  )
  assert.equal((await (await x.req(base, 'GET', undefined, b)).json()).version, null)
  const draft = '我逛旧书店也会上楼翻书，楼梯是石头的吗？'
  const op = { action: 'write', draft, version: start.version, command: crypto.randomUUID() }
  const responses = await Promise.all([
    x.req(base + '/turn', 'POST', op, a),
    x.req(base + '/turn', 'POST', { ...op, command: crypto.randomUUID() }, a),
  ])
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
  x.close()
  x = setup(file)
  let current = await (await x.req(base, 'GET', undefined, a)).json()
  assert.equal(current.step, 2)
  assert.match(current.prompt.line, /小时候/)
  assert.ok(!JSON.stringify(await x.store.many('SELECT * FROM beginner_practice')).includes('楼梯'))
  assert.equal((await x.req(base, 'DELETE', { version: start.version }, a)).status, 409)
  assert.equal(
    (await x.req(base + '/turn', 'POST', { ...op, version: current.version }, b)).status,
    404,
  )
  for (const action of ['write', 'end']) {
    const body = {
      action,
      version: current.version,
      command: crypto.randomUUID(),
      ...(action === 'write' ? { draft: current.prompt.example } : {}),
    }
    current = await (await x.req(base + '/turn', 'POST', body, a)).json()
  }
  assert.equal(current.track.completions, 1)
  const restart = { command: crypto.randomUUID(), version: current.version }
  current = await (await x.req(base + '/restart', 'POST', restart, a)).json()
  assert.equal(current.step, 1)
  assert.equal(current.track.completions, 1)
  assert.equal(current.last, null)
  assert.equal(
    (await (await x.req(base + '/restart', 'POST', restart, a)).json()).version,
    current.version,
  )
  assert.equal((await x.req(base, 'DELETE', { version: current.version }, a)).status, 200)
  assert.equal((await (await x.req(base, 'GET', undefined, a)).json()).track.status, 'new')
  await x.req(base + '/start', 'POST', { consent: true }, a)
  await x.req('workspace', 'DELETE', undefined, a)
  assert.equal(await x.store.one('SELECT * FROM beginner_practice'), undefined)
})

test('a topic change, two different invitations, and polite goodbye keep different meanings', async (t) => {
  const x = setup()
  t.after(x.close)
  const c = await x.accept()
  const next = '过去的事我不想再提了。对了，你之前说周末去看画展，票买好了吗？'
  const res = await (await x.req('coach', 'POST', { ...input, content: next }, c)).json()
  assert.equal(res.pause, false)
  assert.match(res.situation, /票买好了吗/)
  assert.ok(res.choices.every((v: { text: string }) => !v.text.includes('买好了')))
  const repair = await (
    await x.req(
      'learning/review',
      'POST',
      { authorized: true, source: next, draft: '那你和前任到底为什么分手？' },
      c,
    )
  ).json()
  assert.equal(repair.outcome, 'revise')
  assert.match(repair.title, /换的话题/)
  const date = await (
    await x.req(
      'coach',
      'POST',
      {
        ...input,
        content: '这周五晚上不行，得加班。不过下周六说好的碰头地点是地铁站门口对吧？具体几点来着？',
      },
      c,
    )
  ).json()
  assert.equal(date.pause, false)
  assert.match(date.situation, /几点/)
  assert.ok(!JSON.stringify(date.choices).includes('周五'))
  const stop = await (
    await x.req(
      'coach',
      'POST',
      {
        ...input,
        content: '这周日爬山就不去了，以后也别再联系啦，祝你工作顺利！',
        previous: { source: '周日要不要爬山？', sent: '好啊，我们对个时间。' },
      },
      c,
    )
  ).json()
  assert.equal(stop.pause, true)
  assert.deepEqual(stop.choices, [])
})

test('studio coaching takes photo marks, authors a bio from user details, and guides a draft to publication', async (t) => {
  const x = setup()
  t.after(x.close)
  const cookie = await x.accept()
  const req = (path: string, data: unknown) => x.req('learning/' + path, 'POST', data, cookie)
  const check = async (path: string, data: unknown) => {
    const r = await req(path, data)
    assert.equal(r.status, 200)
    return r.json()
  }
  const portrait = { slot: 1, role: 'portrait', clear: true, recent: true }
  assert.equal(
    (await req('photos', { candidates: [{ ...portrait, url: 'not-allowed' }] })).status,
    422,
  )
  assert.equal((await req('photos', { candidates: [portrait, portrait] })).status, 422)
  const picked = await check('photos', {
    candidates: [{ ...portrait, slot: 0, role: 'activity' }, portrait],
  })
  assert.deepEqual([picked.cover, picked.activity], [1, 0])
  assert.equal((await check('photos', { candidates: [{ ...portrait, clear: false }] })).cover, null)
  const bio = { activity: '喜欢音乐', interests: '音乐', detail: '', authorized: true }
  let v = await check('bio-interview', bio)
  assert.equal(v.stage, 'activity')
  assert.match(v.prompt, /歌名/)
  v = await check('bio-interview', { ...bio, activity: '周五弹吉他' })
  assert.equal(v.stage, 'detail')
  v = await check('bio-interview', {
    ...bio,
    activity: '周五弹吉他',
    detail: '琴弦换过以后亮了很多',
  })
  assert.match(v.bio, /周五弹吉他/)
  assert.match(v.hook, /琴弦/)
  const post = { authorized: true, body: '', pictures: 0, existing: 0, repeated: false }
  for (const m of [
    post,
    { ...post, body: '开心' },
    { ...post, body: '做了一碗面', repeated: true },
  ])
    assert.equal((await check('moment-review', m)).ready, false)
  assert.equal((await check('moment-review', { ...post, pictures: 1 })).ready, true)
  assert.equal((await req('moment-review', { ...post, authorized: false })).status, 403)
  const coaching = {
    portraitChecked: true,
    plainBio: false,
    plainHook: false,
    duplicatePost: false,
    unfinishedPost: false,
  }
  for (const [over, href] of [
    [{ portraitChecked: false }, '#/profile/photos'],
    [{ plainBio: true }, '#/profile/bio'],
    [{ duplicatePost: true }, '#/profile/moments'],
  ] as const)
    assert.equal(
      (await check('plan', { profile: completeProfile, coaching: { ...coaching, ...over } })).next
        .href,
      href,
    )
  assert.match(
    (
      await check('plan', {
        profile: { ...completeProfile, moments: 0 },
        coaching: { ...coaching, unfinishedPost: true },
      })
    ).next.action,
    /草稿/,
  )
})
const freeTarget = {
  AI_BASE_URL: 'http://127.0.0.1:11434/v1',
  AI_API_KEY: 'fictional',
  AI_MODEL: 'local-test',
}
const freeConsent = {
  providerConsent: true,
  providerHost: '127.0.0.1:11434',
  providerModel: 'local-test',
}
const freeResult = (n: number, part = {}) =>
  Response.json({
    choices: [
      {
        message: {
          content: JSON.stringify({
            reply: '我觉得这次烤的面包外皮很脆。',
            feedback: '你问了外皮。',
            next: '接住这个细节。',
            ended: false,
            memory: '本轮说到了烤面包' + n,
            ...part,
          }),
        },
      },
    ],
  })
test('live practice handles consent, four recent exchanges, a rolling summary, 18 turns, retries and expiry', async (t) => {
  let calls = 0
  const x = setup(':memory:', {
    ...freeTarget,
    providerFetch: async (_url, options) => {
      const payload = JSON.parse(String(options?.body))
      const context = JSON.parse(payload.messages[1].content)
      const history = payload.messages.slice(3, -1) as { role: string; content: string }[]
      const data = {
        ...context,
        recent: history.filter((x) => x.role === 'user').map((x) => ({ mine: x.content })),
        learnerMessage: payload.messages.at(-1).content,
      }
      assert.equal(payload.messages.at(-1).role, 'user')
      calls++
      assert.equal(data.recent.length, Math.min(4, calls - 1))
      if (calls > 1) {
        assert.equal(data.recent.at(-1).mine, '学员练习' + (calls - 1))
        assert.equal(data.memory, '本轮说到了烤面包' + (calls - 1))
      }
      assert.ok(!JSON.stringify(data).includes('12345678'))
      assert.equal(data.learnerMessage, '学员练习' + calls)
      const flawedNotes = [
        '学员练习让我想到那家面包店。',
        '你说过“虚构的另一句话”。',
        '你提到‘一件没说过的事’。',
      ]
      return freeResult(calls, {
        anchor: '学员练习',
        ...(calls % 2 === 0 && { feedback: flawedNotes[(calls / 2) % flawedNotes.length] }),
      })
    },
  })
  t.after(x.close)
  const a = await x.accept(),
    other = await x.accept()
  const req = (path: string, method: string, body: unknown, who = a) =>
    x.req('learning/free' + path, method, body, who)
  const start = { consent: true, scene: 'myPost', detail: '烤面包，虚构联系号 13812345678' }
  assert.equal((await req('/start', 'POST', { ...start, consent: false })).status, 403)
  assert.equal((await req('/start', 'POST', { ...start, scene: 'constructor' })).status, 422)
  const first = await req('/start', 'POST', start)
  let { run } = await first.json()
  assert.match(run.detail, /〔电话〕/)
  assert.equal(run.turns, 0)
  assert.equal((await (await req('', 'GET', undefined, other)).json()).run, null)
  const op = {
    version: run.version,
    command: crypto.randomUUID(),
    message: '学员练习1',
    ...freeConsent,
  }
  assert.equal((await req('/turn', 'POST', op, other)).status, 404)
  assert.equal((await req('/turn', 'POST', { ...op, providerConsent: false })).status, 403)
  assert.equal((await req('/turn', 'POST', { ...op, providerModel: 'stale' })).status, 409)
  assert.equal(calls, 0)
  for (let n = 1; n <= 18; n++) {
    if (n === 9 || n === 17) {
      assert.equal(
        (await req('/turn', 'POST', { ...op, version: run.version, command: crypto.randomUUID() }))
          .status,
        429,
      )
      await x.store.write('UPDATE sessions SET window_start=0')
    }
    const body = {
      ...op,
      version: run.version,
      command: crypto.randomUUID(),
      message: '学员练习' + n,
    }
    const r = await req('/turn', 'POST', body)
    assert.equal(r.status, 200)
    run = (await r.json()).run
    assert.equal(run.turns, n)
    if (n <= 2) {
      const plan = await (
        await x.req('learning/plan', 'POST', { profile: completeProfile }, a)
      ).json()
      assert.equal(plan.next.href, n === 1 ? '#/learn/free' : '#/analyze/contact')
    }
    assert.equal(run.recent.length, Math.min(n, 4))
    assert.equal(run.recent.at(-1).feedbackSource, n % 2 ? 'model' : 'rule')
    if (n % 2 === 0) assert.match(run.recent.at(-1).next, /外皮很脆/)
    assert.ok(!run.recent.at(-1).feedback.includes('虚构的另一句'))
    const replay = await (await req('/turn', 'POST', body)).json()
    assert.deepEqual(replay.run, run)
    assert.equal(calls, n)
  }
  assert.equal((await req('/turn', 'POST', op)).status, 409)
  assert.equal((await req('', 'DELETE', { version: op.version })).status, 409)
  const ended = await (
    await req('/turn', 'POST', {
      ...op,
      message: '请不要再联系我。',
      version: run.version,
      command: crypto.randomUUID(),
    })
  ).json()
  assert.equal(ended.run.ended, true)
  assert.equal(ended.run.recent.at(-1).reply, '')
  assert.equal(calls, 18)
  await x.store.write('UPDATE free_practice SET expires=0')
  assert.equal((await (await req('', 'GET', undefined)).json()).run, null)
  await prune(x.store)
  assert.equal(await x.store.one('SELECT owner FROM free_practice'), undefined)
})
test('a pending model answer cannot overwrite a deletion, replacement session or retry after a provider error', async (t) => {
  let begin!: () => void, release!: () => void
  const invoked = new Promise<void>((yes) => (begin = yes)),
    wait = new Promise<void>((yes) => (release = yes))
  let count = 0
  const x = setup(':memory:', {
    ...freeTarget,
    providerFetch: async () => {
      count++
      if (count === 1) {
        begin()
        await wait
      }
      if (count === 2) return Response.json({ choices: [] })
      return freeResult(count)
    },
  })
  t.after(x.close)
  const a = await x.accept()
  const request = (path: string, body: unknown, method = 'POST') =>
    x.req('learning/free' + path, method, body, a)
  const start = async () =>
    (await (await request('/start', { scene: 'opener', consent: true })).json()).run
  const old = await start()
  const body = {
    ...freeConsent,
    version: old.version,
    command: crypto.randomUUID(),
    message: '我试了一张新速写',
  }
  const ongoing = request('/turn', body)
  await invoked
  assert.equal((await request('/turn', { ...body, command: crypto.randomUUID() })).status, 409)
  assert.equal((await request('', { version: old.version }, 'DELETE')).status, 200)
  const fresh = await start()
  release()
  assert.equal((await ongoing).status, 409)
  const retry = { ...body, version: fresh.version, command: crypto.randomUUID() }
  assert.equal((await request('/turn', retry)).status, 502)
  assert.equal((await (await request('', undefined, 'GET')).json()).run.turns, 0)
  assert.equal((await (await request('/turn', retry)).json()).run.turns, 1)
  await x.req('workspace', 'DELETE', undefined, a)
  assert.equal(await x.store.one('SELECT owner FROM free_practice'), undefined)
  const demo = setup()
  t.after(demo.close)
  assert.equal(
    (
      await demo.req(
        'learning/free/start',
        'POST',
        { scene: 'opener', consent: true },
        await demo.accept(),
      )
    ).status,
    503,
  )
})

test('obvious off-topic model output is retried once, old answers never become learner turns', async (t) => {
  let calls = 0
  const x = setup(':memory:', {
    ...freeTarget,
    providerFetch: async (_url, opt) => {
      calls++
      const messages = JSON.parse(String(opt?.body)).messages
      assert.equal(messages.at(-1).content, '橘猫在蜷着还是伸懒腰？我当时很好奇。')
      if (calls === 2) assert.match(messages[0].content, /重新读/)
      return freeResult(calls, {
        anchor: '橘猫',
        reply: calls === 2 ? '橘猫在晒太阳，伸了个懒腰。' : calls === 3 ? '我们书店主要卖新书。' : '还可以，谢谢。有点忙。',
      })
    },
  })
  t.after(x.close)
  const cookie = await x.accept()
  const start = await (
    await x.req('learning/free/start', 'POST', { scene: 'opener', consent: true }, cookie)
  ).json()
  const op = {
    message: '橘猫在蜷着还是伸懒腰？我当时很好奇。',
    version: start.run.version,
    command: crypto.randomUUID(),
    ...freeConsent,
  }
  const first = await (await x.req('learning/free/turn', 'POST', op, cookie)).json()
  assert.equal(calls, 2)
  assert.equal(first.run.turns, 1)
  assert.match(first.run.recent[0].reply, /懒腰/)
  const failed = await x.req(
    'learning/free/turn',
    'POST',
    { ...op, version: first.run.version, command: crypto.randomUUID() },
    cookie,
  )
  assert.equal(failed.status, 502)
  assert.equal(calls, 4)
  const stored = await (await x.req('learning/free', 'GET', undefined, cookie)).json()
  assert.deepEqual(stored.run, first.run)
})
