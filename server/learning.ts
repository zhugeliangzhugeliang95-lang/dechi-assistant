import { Hono } from 'hono'
import { freePractice } from './freePractice.ts'
import { object, session, permission, fail } from './http.ts'
import type { Runtime } from './http.ts'
import { redact } from '../shared/domain.ts'
import type {
  LearningPlan,
  PracticeView,
  PracticeRecap,
  PracticeCard,
  ProfileSignals,
} from '../shared/learning.ts'
import { tracks } from './practiceContent.ts'
import type { Track } from './practiceContent.ts'
import { replyState } from './pace.ts'
import { choosePhotos, checkMoment, interviewBio } from './studioGuide.ts'
import { profileTasks, type StudioSignals } from '../shared/studioGuide.ts'
import { providerInfo } from './provider.ts'
import { reviewBio } from './profileReview.ts'
import { reviewDraft } from './draftReview.ts'
import { restricted } from './guidance.ts'
import type { Store } from './storage.ts'

interface Run {
  node: string
  step: number
  completions: number
  version: string
  last_command: string | null
  last_result: string | null
}
const readRun = (db: Store, owner: string, id: string) =>
  db.one<Run>(
    'SELECT node,step,completions,version,last_command,last_result FROM beginner_practice WHERE owner=? AND track=?',
    owner,
    id,
  )
const trackFor = (id: string) =>
  tracks.find((track) => track.id === id) ?? fail(404, '没有找到这项练习。')
function card(track: Track, run?: Pick<Run, 'node' | 'completions'>): PracticeCard {
  return {
    id: track.id,
    title: track.title,
    skill: track.skill,
    status: run ? (run.node ? 'active' : 'complete') : 'new',
    completions: run?.completions ?? 0,
  }
}
type TurnResult = NonNullable<PracticeView['last']> & { recap?: PracticeRecap[] }
function turnResult(run?: Run): TurnResult | null {
  return run?.last_result ? (JSON.parse(run.last_result) as TurnResult) : null
}
function view(track: Track, run?: Run): PracticeView {
  const result = turnResult(run)
  const e = run?.node ? track.nodes[run.node] : null
  const prompt = e && {
    speaker: e.speaker,
    line: e.line,
    task: e.task,
    hint: e.hint,
    example: e.example,
  }
  return {
    track: card(track, run),
    version: run?.version ?? null,
    step: run?.step ?? 0,
    total: track.total,
    prompt,
    last: result
      ? { task: result.task, feedback: result.feedback, advanced: result.advanced }
      : null,
    recap: result?.recap ?? [],
  }
}
const signalFlags = [
  'portrait',
  'activityPhoto',
  'hasName',
  'hasBio',
  'hasInterest',
  'hasConversationHook',
] as const
function signals(input: unknown): ProfileSignals {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return fail(422, '需要主页完成项。')
  const raw = input as Record<string, unknown>
  const count = (x: unknown, max: number) =>
    typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max
  if (
    Object.keys(raw).length !== signalFlags.length + 2 ||
    signalFlags.some((k) => typeof raw[k] !== 'boolean') ||
    !count(raw.outfitPieces, 3) ||
    !count(raw.moments, 12)
  )
    return fail(422, '主页完成项应为勾选状态及有效数量。')
  return raw as unknown as ProfileSignals
}
function studioSignals(v: unknown): StudioSignals | undefined {
  if (v === undefined) return undefined
  const keys = ['portraitChecked', 'plainBio', 'plainHook', 'duplicatePost', 'unfinishedPost']
  if (
    !v ||
    typeof v !== 'object' ||
    Object.keys(v).length !== keys.length ||
    keys.some((k) => typeof (v as Record<string, unknown>)[k] !== 'boolean')
  )
    return fail(422, '主页辅导项无效。')
  return v as StudioSignals
}
function textField(raw: unknown, max: number) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > max)
    return fail(422, '请填写有效文字，并检查字数上限。')
  return redact(raw)
}
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(value)
export const learning = new Hono<Runtime>()
learning.route('/free', freePractice)
learning.post('/plan', async (c) => {
  const owner = session(c).id
  const b = await object(c)
  const tasks = profileTasks(signals(b.profile), studioSignals(b.coaching))
  const runs = await c.env.db.many<{ track: string; node: string; completions: number }>(
    'SELECT track,node,completions FROM beginner_practice WHERE owner=?',
    owner,
  )
  const practices = tracks.map((track) =>
    card(
      track,
      runs.find((r) => r.track === track.id),
    ),
  )
  const task = tasks.find((x) => !x.ready)
  const ongoing = practices.find((x) => x.status === 'active')
  const drill = ongoing ?? practices.find((x) => !x.completions)
  const transfer = {
    title: '用自己写的第一句试一次',
    action:
      '已经有获准使用的真实素材时，选一句对方原话，到聊天军师里检查自己的草稿。也可以继续陪练。',
    href: '#/analyze/contact',
  }
  let next = transfer
  if (task) next = { title: task.title, action: task.action, href: task.href }
  else if (!ongoing && providerInfo(c.env).mode === 'live') {
    const free = await c.env.db.one<{ turns: number; ended: number }>(
      'SELECT turns,ended FROM free_practice WHERE owner=? AND expires>?',
      owner,
      Date.now(),
    )
    if (!free || (!free.ended && free.turns < 2))
      next = {
        title: free?.turns ? '接住刚才那句回复' : '用自己的话和 AI 练一轮',
        action: free?.turns
          ? '读一遍刚才的回复，选你最想接的一个细节。卡住时打开这一轮的提示。'
          : '选一个虚构场景，自己写第一句。对方会接着你写的细节回应。',
        href: '#/learn/free',
      }
  } else if (drill) next = { title: drill.title, action: drill.skill, href: '#/learn/' + drill.id }
  return c.json({ tasks, practices, next } satisfies LearningPlan)
})
learning.post('/photos', async (c) => {
  session(c)
  const b = await object(c)
  return c.json(choosePhotos(b.candidates))
})
learning.post('/moment-review', async (c) => {
  session(c)
  const b = await object(c)
  permission(b.authorized, '请确认可以检查本条配文。')
  if (
    typeof b.body !== 'string' ||
    b.body.length > 240 ||
    typeof b.repeated !== 'boolean' ||
    typeof b.pictures !== 'number' ||
    !Number.isInteger(b.pictures) ||
    b.pictures < 0 ||
    b.pictures > 9 ||
    typeof b.existing !== 'number' ||
    !Number.isInteger(b.existing) ||
    b.existing < 0 ||
    b.existing > 12
  )
    return fail(422, '请核对配文和配图数量。')
  return c.json(checkMoment(redact(b.body), b.pictures, b.repeated, b.existing))
})
learning.post('/bio-interview', async (c) => {
  session(c)
  const b = await object(c)
  permission(b.authorized, '请确认使用自己的经历。')
  if (
    typeof b.activity !== 'string' ||
    b.activity.length > 55 ||
    typeof b.detail !== 'string' ||
    b.detail.length > 65 ||
    typeof b.interests !== 'string' ||
    b.interests.length > 140
  )
    return fail(422, '请核对活动、细节和兴趣的长度。')
  return c.json(interviewBio(redact(b.activity), redact(b.detail), redact(b.interests)))
})
learning.post('/bio-review', async (c) => {
  session(c)
  const b = await object(c)
  permission(b.authorized, '请确认使用自己的简介文字。')
  function field(raw: unknown, max: number) {
    if (typeof raw !== 'string' || raw.length > max)
      return fail(422, '请检查简介、兴趣和可聊细节的长度。')
    return redact(raw).trim()
  }
  const bio = field(b.bio, 160),
    interests = field(b.interests, 140),
    hook = field(b.hook, 130)
  if (!bio && !interests && !hook) return fail(422, '先写一点你真实做过或喜欢的事。')
  return c.json(reviewBio(bio, interests, hook))
})
learning.post('/review', async (c) => {
  session(c)
  const b = await object(c)
  permission(b.authorized, '请先核对素材使用权及脱敏内容。')
  const state = b.state ?? 'open'
  if (!replyState(state)) return fail(422, '对话状态无效。')
  const source =
    state !== 'open' && (b.source === '' || b.source === undefined) ? '' : textField(b.source, 1600)
  const draft = textField(b.draft, 500)
  if (restricted(source)) return fail(422, '请移除私人身份信息，只保留双方愿意分享的日常素材。')
  return c.json(reviewDraft(source, draft, state))
})
learning.get('/practice/:id', async (c) => {
  const owner = session(c).id,
    track = trackFor(c.req.param('id'))
  return c.json(view(track, await readRun(c.env.db, owner, track.id)))
})
learning.post('/practice/:id/start', async (c) => {
  const owner = session(c).id,
    track = trackFor(c.req.param('id')),
    b = await object(c)
  permission(b.consent, '请确认允许保存这项练习的进度。')
  await c.env.db.write(
    "INSERT INTO beginner_practice(owner,track,node,version) VALUES (?,?,'start',?) ON CONFLICT(owner,track) DO NOTHING",
    owner,
    track.id,
    crypto.randomUUID(),
  )
  return c.json(view(track, await readRun(c.env.db, owner, track.id)))
})
learning.post('/practice/:id/turn', async (c) => {
  const owner = session(c).id,
    track = trackFor(c.req.param('id')),
    b = await object(c)
  if (!uuid(b.command) || !uuid(b.version)) return fail(422, '练习版本或操作编号无效。')
  const db = c.env.db
  const current = await readRun(db, owner, track.id)
  if (!current) return fail(404, '请先开始这项练习。')
  if (current.last_command === b.command) return c.json(view(track, current))
  if (current.version !== b.version) return fail(409, '这项练习已在别处更新，请重新读取当前回合。')
  const e = track.nodes[current.node]
  if (!e) return fail(409, '练习已经结束，可以选择重新练习。')
  if (b.action !== 'write' && b.action !== 'wait' && b.action !== 'end')
    return fail(422, '请选择写一句、等待或结束。')
  if (b.action !== 'write' && b.draft !== undefined) return fail(422, '等待或结束无需提交草稿。')
  const draft = b.action === 'write' ? textField(b.draft, 500) : ''
  const state =
    e.skill === 'busy' || e.skill === 'noInvite' || e.skill === 'silent' || e.skill === 'declined'
      ? e.skill
      : 'open'
  const feedback = reviewDraft(e.line, draft, state, b.action, e)
  const advanced = feedback.outcome === 'ready'
  const next = advanced
    ? e.branch?.words.some((w) => draft.includes(w))
      ? e.branch.next
      : e.next
    : current.node
  // The curriculum supplies every stored string. Keep one summary per encountered round.
  const recap = turnResult(current)?.recap ?? []
  const previous = recap.find((item) => item.task === e.task)
  const round = {
    task: e.task,
    revisions: (previous?.revisions ?? 0) + (advanced ? 0 : 1),
    reminder: advanced ? previous?.reminder || e.hint : feedback.tryNext,
    complete: advanced,
  }
  const last = JSON.stringify({
    task: e.task,
    feedback,
    advanced,
    recap: [...recap.filter((item) => item.task !== e.task), round],
  })
  const changed = await db.write(
    'UPDATE beginner_practice SET node=?,step=?,completions=completions+?,last_result=?,version=?,last_command=? WHERE owner=? AND track=? AND version=?',
    next ?? '',
    current.step + (advanced && next ? 1 : 0),
    advanced && !next ? 1 : 0,
    last,
    crypto.randomUUID(),
    b.command,
    owner,
    track.id,
    current.version,
  )
  const latest = await readRun(db, owner, track.id)
  if (!latest || (!changed && latest.last_command !== b.command))
    return fail(409, '当前回合已发生变化，请重新读取。')
  return c.json(view(track, latest))
})
learning.post('/practice/:id/restart', async (c) => {
  const owner = session(c).id,
    track = trackFor(c.req.param('id')),
    b = await object(c)
  if (!uuid(b.command) || !uuid(b.version)) return fail(422, '需要有效的操作编号和练习版本。')
  const changed = await c.env.db.write(
    "UPDATE beginner_practice SET node='start',step=1,last_result=NULL,version=?,last_command=? WHERE owner=? AND track=? AND version=? AND node=''",
    crypto.randomUUID(),
    b.command,
    owner,
    track.id,
    b.version,
  )
  const latest = await readRun(c.env.db, owner, track.id)
  if (!latest || (!changed && latest.last_command !== b.command))
    return fail(409, '先完成当前练习，或重新读取进度。')
  return c.json(view(track, latest))
})
learning.delete('/practice/:id', async (c) => {
  const owner = session(c).id,
    track = trackFor(c.req.param('id')),
    b = await object(c)
  if (!uuid(b.version)) return fail(422, '需要当前练习的版本。')
  const changed = await c.env.db.write(
    'DELETE FROM beginner_practice WHERE owner=? AND track=? AND version=?',
    owner,
    track.id,
    b.version,
  )
  if (!changed && (await readRun(c.env.db, owner, track.id)))
    return fail(409, '当前回合已更新，请重新读取后再清除。')
  return c.json(view(track))
})
