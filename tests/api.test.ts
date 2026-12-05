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
