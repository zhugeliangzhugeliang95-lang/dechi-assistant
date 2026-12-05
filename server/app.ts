import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { DateNote, MemoryItem, Scene } from '../shared/domain.ts'
import { redact, scenarios } from '../shared/domain.ts'
import { boundaryAdvice, demoAdvice, observe, restricted } from './guidance.ts'
import { liveAdvice, providerInfo } from './provider.ts'
import type { ProviderConfig } from './provider.ts'
import { DAY, prune } from './storage.ts'
import type { Store } from './storage.ts'

interface Session {
  id: string
  expires: number
}
export interface Bindings extends ProviderConfig {
  cookieName?: string
  db: Store
  identity?: string
  APP_ORIGIN?: string
  providerFetch?: typeof fetch
}
type Runtime = { Bindings: Bindings; Variables: { session?: Session } }
type C = Context<Runtime>
const cookieName = (c: C) => c.env.cookieName ?? 'dc_session'
const fail = (
  code: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 502 | 503,
  message: string,
): never => {
  throw new HTTPException(code, { message })
}
async function object(c: C): Promise<Record<string, unknown>> {
  let value: unknown
  try {
    value = await c.req.json()
  } catch {
    return fail(400, '请输入有效的 JSON 内容。')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return fail(400, '提交的内容格式有误。')
  return value as Record<string, unknown>
}
function content(value: unknown, max: number, required = true): string {
  if (value === undefined && !required) return ''
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    return fail(422, '请补全必填文字，并检查字数限制。')
  const result = redact(value)
  if (restricted(result))
    return fail(422, '请移除敏感身份信息、未成年人或施压相关内容，只描述双方自愿分享的日常话题。')
  return result
}
function permission(v: unknown, msg: string) {
  if (v !== true) fail(403, msg)
}
function session(c: C) {
  return c.get('session') ?? fail(401, '请先确认成年并进入工作区。')
}
async function tokenId(token: string, identity: string) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(identity + '/' + token),
  )
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}
function contextFields(body: Record<string, unknown>) {
  permission(body.authorized, '请先确认已获许可并审核脱敏文字。')
  return { content: content(body.content, 1600), interests: content(body.interests, 180, false) }
}
export const app = new Hono<Runtime>()
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store, private')
  c.header('X-Content-Type-Options', 'nosniff')
  if (!['GET', 'HEAD'].includes(c.req.method)) {
    const origin = c.req.header('Origin')
    const expectedOrigin = c.env.APP_ORIGIN || new URL(c.req.url).origin
    if (
      (origin && origin !== expectedOrigin) ||
      c.req.header('Sec-Fetch-Site') === 'cross-site' ||
      c.req.header('X-Dechi-Action') !== 'reviewed'
    )
      return fail(403, '请从当前工作区提交。')
    if (
      c.req.method !== 'DELETE' &&
      !/^application\/json(?:;|$)/i.test(c.req.header('Content-Type') ?? '')
    )
      return fail(415, '接口仅接受 JSON 文字。')
  }
  const raw = getCookie(c, cookieName(c))
  if (raw && /^[a-f\d-]{72}$/.test(raw)) {
    const key = await tokenId(raw, c.env.identity ?? 'device')
    const found = await c.env.db.one<Session>(
      'SELECT id, expires FROM sessions WHERE id=? AND expires>?',
      key,
      Date.now(),
    )
    if (found) c.set('session', found)
  }
  await next()
})
app.use(
  '/api/*',
  bodyLimit({
    maxSize: 16_384,
    onError: (c) => c.json({ error: '文字过长，请缩短后再试。' }, 413),
  }),
)
app.get('/api/status', (c) => c.json({ adult: !!c.get('session'), ...providerInfo(c.env) }))
app.get('/api/profile-key', async (c) => {
  const current = session(c)
  return c.json({ key: await tokenId(current.id, 'device-profile'), expires: current.expires })
})
app.post('/api/session', async (c) => {
  const b = await object(c)
  permission(b.adult, '工作区仅面向已满 18 周岁的用户。')
  if (!c.get('session')) {
    const raw = crypto.randomUUID() + crypto.randomUUID()
    await prune(c.env.db)
    await c.env.db.write(
      'INSERT INTO sessions (id,expires) VALUES (?,?)',
      await tokenId(raw, c.env.identity ?? 'device'),
      Date.now() + 30 * DAY,
    )
    setCookie(c, cookieName(c), raw, {
      path: '/',
      httpOnly: true,
      secure: new URL(c.env.APP_ORIGIN || c.req.url).protocol === 'https:',
      sameSite: 'Strict',
      maxAge: 30 * 86400,
    })
  }
  return c.json({ adult: true, ...providerInfo(c.env) })
})
app.post('/api/observations', async (c) => {
  session(c)
  const v = contextFields(await object(c))
  return c.json(observe(v.content, v.interests))
})
app.post('/api/coach', async (c) => {
  const s = session(c),
    b = await object(c),
    fields = contextFields(b)
  if (!scenarios.includes(b.scene as Scene)) return fail(422, '请选择有效情境。')
  let memory = ''
  if (b.memoryId) {
    if (typeof b.memoryId !== 'string') return fail(422, '记忆编号有误。')
    const item = await c.env.db.one<MemoryItem>(
      'SELECT body FROM memories WHERE id=? AND owner=? AND expires>?',
      b.memoryId,
      s.id,
      Date.now(),
    )
    if (!item) return fail(404, '选择的记忆已过期或已删除，请重新选择。')
    memory = item.body
  }
  let previous
  if (b.previous !== undefined) {
    if (!b.previous || typeof b.previous !== 'object' || Array.isArray(b.previous))
      return fail(422, '上一轮素材格式有误。')
    const turn = b.previous as Record<string, unknown>
    previous = { source: content(turn.source, 1600), sent: content(turn.sent, 500) }
  }
  const scene = b.scene as Scene
  const bounded = boundaryAdvice(
    [fields.content, memory, previous?.source, previous?.sent].filter(Boolean).join('\n'),
  )
  if (bounded) return c.json(bounded)
  const state = providerInfo(c.env)
  if (state.mode === 'unavailable') return fail(503, '模型配置不完整，请在服务端核对设置。')
  if (state.mode === 'demo')
    return c.json(demoAdvice(scene, fields.content, fields.interests, memory, previous))
  permission(b.providerConsent, '请确认本次提交给页面标示的模型服务。')
  if (b.providerHost !== state.provider || b.providerModel !== state.model)
    return fail(409, '模型服务已经变更，请刷新页面，核对服务后重新授权。')
  const now = Date.now(),
    cutoff = now - 60_000
  const used = await c.env.db.write(
    'UPDATE sessions SET attempts=CASE WHEN window_start<=? THEN 1 ELSE attempts+1 END, window_start=CASE WHEN window_start<=? THEN ? ELSE window_start END WHERE id=? AND (window_start<=? OR attempts<8)',
    cutoff,
    cutoff,
    now,
    s.id,
    cutoff,
  )
  if (!used) return fail(429, '本工作区一分钟最多提交 8 次，请稍后再试。')
  try {
    return c.json(
      await liveAdvice(
        c.env,
        { scene, ...fields, memory, previous },
        c.env.providerFetch,
        c.req.raw.signal,
      ),
    )
  } catch {
    return fail(502, '模型暂时没有返回可用建议，输入仍留在页面，可稍后重试。')
  }
})
app.get('/api/memories', async (c) => {
  const s = session(c)
  const onlyQuotes = c.req.query('kind') === 'quote'
  return c.json(
    await c.env.db.many<MemoryItem>(
      'SELECT id, body, kind, expires FROM memories WHERE owner=? AND expires>?' +
        (onlyQuotes ? " AND kind='quote'" : '') +
        ' ORDER BY rowid DESC',
      s.id,
      Date.now(),
    ),
  )
})
app.post('/api/memories', async (c) => {
  const s = session(c),
    b = await object(c)
  permission(b.consent, '请明确授权保存这一条背景。')
  const kind = b.kind === undefined ? 'note' : b.kind
  if (kind !== 'note' && kind !== 'quote') return fail(422, '请选择有效的背景类型。')
  const body = content(b.body, 180),
    id = crypto.randomUUID(),
    expires = Math.min(s.expires, Date.now() + 30 * DAY)
  if (kind === 'quote')
    await c.env.db.write('DELETE FROM memories WHERE owner=? AND expires<=?', s.id, Date.now())
  const saved = await c.env.db.write(
    'INSERT OR IGNORE INTO memories (id,owner,body,kind,expires) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM memories WHERE owner=? AND expires>?)<30',
    id,
    s.id,
    body,
    kind,
    expires,
    s.id,
    Date.now(),
  )
  if (!saved && kind === 'quote') {
    const existing = await c.env.db.one<MemoryItem>(
      "SELECT id, body, kind, expires FROM memories WHERE owner=? AND body=? AND kind='quote' AND expires>?",
      s.id,
      body,
      Date.now(),
    )
    if (existing) return c.json(existing)
  }
  if (!saved) return fail(409, '已保存 30 条背景，请先删除用不到的条目。')
  return c.json({ id, body, kind, expires }, 201)
})
app.get('/api/memories/:id', async (c) => {
  const row = await c.env.db.one<MemoryItem>(
    'SELECT id, body, kind, expires FROM memories WHERE id=? AND owner=? AND expires>?',
    c.req.param('id'),
    session(c).id,
    Date.now(),
  )
  if (!row) return fail(404, '这条背景已删除或已到期。')
  return c.json(row)
})
app.delete('/api/memories/:id', async (c) => {
  if (
    !(await c.env.db.write(
      'DELETE FROM memories WHERE owner=? AND id=?',
      session(c).id,
      c.req.param('id'),
    ))
  )
    return fail(404, '该条目不存在或已经删除。')
  return c.json({ ok: true })
})
app.get('/api/dates', async (c) =>
  c.json(
    await c.env.db.many<DateNote>(
      'SELECT id,title,moment,place,review,updated FROM dates WHERE owner=? ORDER BY moment DESC',
      session(c).id,
    ),
  ),
)
function scheduleFields(b: Record<string, unknown>) {
  const title = content(b.title, 60),
    place = content(b.place, 80),
    moment = String(b.moment ?? '')
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(moment) ||
    !Number.isFinite(Date.parse(moment)) ||
    new Date(moment).toISOString() !== moment
  )
    return fail(422, '请选择有效的日期和时间。')
  return { title, place, moment }
}
app.post('/api/dates', async (c) => {
  const s = session(c),
    b = await object(c)
  permission(b.consent, '请确认愿意保存这份安排。')
  const id = crypto.randomUUID(),
    updated = Date.now()
  const { title, place, moment } = scheduleFields(b)
  const saved = await c.env.db.write(
    'INSERT INTO dates (id,owner,title,moment,place,updated) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM dates WHERE owner=?)<50',
    id,
    s.id,
    title,
    moment,
    place,
    updated,
    s.id,
  )
  if (!saved) return fail(409, '手记已达 50 条，请先整理已有安排。')
  return c.json({ id, title, place, moment, review: '', updated }, 201)
})
app.patch('/api/dates/:id', async (c) => {
  const s = session(c),
    b = await object(c)
  permission(b.consent, '请确认愿意保存这次修改。')
  const id = c.req.param('id')
  const revision = b.expectedUpdated ?? null
  if (revision !== null && (typeof revision !== 'number' || !Number.isSafeInteger(revision)))
    return fail(422, '记录版本有误，请重新读取。')
  const editingPlan = 'title' in b || 'moment' in b || 'place' in b
  if (editingPlan === 'review' in b) return fail(422, '请分别提交完整安排或复盘。')
  const where = ' WHERE owner=? AND id=? AND (? IS NULL OR updated=?)'
  const args = [Date.now(), s.id, id, revision, revision] as const
  let changed: number
  if (editingPlan) {
    const plan = scheduleFields(b)
    changed = await c.env.db.write(
      'UPDATE dates SET title=?,place=?,moment=?,updated=MAX(updated+1,?)' + where,
      plan.title,
      plan.place,
      plan.moment,
      ...args,
    )
  } else {
    const review = content(b.review, 800, false)
    changed = await c.env.db.write(
      'UPDATE dates SET review=?,updated=MAX(updated+1,?)' + where,
      review,
      ...args,
    )
  }
  if (!changed) {
    if (await c.env.db.one('SELECT id FROM dates WHERE owner=? AND id=?', s.id, id))
      return fail(409, '这份手记已在其他页面修改，请重新读取后再编辑。')
    return fail(404, '找不到这份手记。')
  }
  return c.json({ ok: true })
})
app.delete('/api/dates/:id', async (c) => {
  if (
    !(await c.env.db.write(
      'DELETE FROM dates WHERE owner=? AND id=?',
      session(c).id,
      c.req.param('id'),
    ))
  )
    return fail(404, '找不到这份手记。')
  return c.json({ ok: true })
})
app.delete('/api/workspace', async (c) => {
  await c.env.db.write('DELETE FROM sessions WHERE id=?', session(c).id)
  deleteCookie(c, cookieName(c), { path: '/' })
  return c.json({ ok: true })
})
app.notFound((c) => c.json({ error: '找不到这个接口。' }, 404))
app.onError((e, c) =>
  e instanceof HTTPException
    ? c.json({ error: e.message }, e.status)
    : c.json({ error: '工作区暂时不可用，请稍后再试。' }, 503),
)
