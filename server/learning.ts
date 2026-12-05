import { Hono } from 'hono'
import { object, session, permission, fail } from './http.ts'
import type { Runtime } from './http.ts'
import { redact } from '../shared/domain.ts'
import type {
  LearningPlan,
  PracticeView,
  PracticeRecap,
  PracticeCard,
  ProfileSignals,
  ProfileTask,
} from '../shared/learning.ts'
import { tracks } from './practiceContent.ts'
import type { Track } from './practiceContent.ts'
import { replyState } from './pace.ts'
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
function profileTasks(p: ProfileSignals): ProfileTask[] {
  return [
    {
      title: '选一张认得出你的首图',
      href: '#/profile/photos',
      ready: p.portrait,
      action:
        '找一张最近的单人实拍放到第一格。手头没有，就白天靠窗站半步，请朋友和你说话时拍两张，自己挑一张。',
      check: '缩小到头像大小，自己仍能认出脸。系统只检查首图位置是否有照片。',
    },
    {
      title: '用自己常穿的衣服搭一套',
      href: '#/profile/style',
      ready: p.outfitPieces >= 2,
      action:
        p.outfitPieces === 1
          ? '你已经放好一件。补一件平时真会和它一起穿的衣物，再选出门场合和打理头发的时间。'
          : '先选真实的出门场合。在上衣和下装各记一件现有单品，选平时打理头发的时间，照镜子试穿一次。',
      check: '至少两个衣物位置有名称或实拍。发型和实际舒适度由自己确认。',
    },
    {
      title: '补一张正在做事的照片',
      href: '#/profile/photos',
      ready: p.activityPhoto,
      action:
        '从做饭、骑车、看展里挑一件自己真的做过的事，把看得出动作或作品的照片放进「正在做的事」。',
      check: '让朋友只看这张图，说说你在做什么。系统检查的是第三个照片位。',
    },
    {
      title: '写一段别人能接话的介绍',
      href: '#/profile/bio',
      ready: p.hasName && p.hasBio && p.hasInterest && p.hasConversationHook,
      action: !p.hasBio
        ? '先写自己最近具体做过的一件事，用日常说话的口气写一句。再补昵称、一个兴趣，以及你愿意聊的细节。'
        : !p.hasName
          ? '介绍已经有了，补一个愿意被称呼的昵称。'
          : !p.hasInterest
            ? '从简介里找出一件真喜欢的事，填到「我的真实兴趣」。'
            : '在「别人可以从哪件事跟我聊」写一个细节，例如哪段路线最值得停下来。',
      check: '昵称、简介、真实兴趣和可聊细节四项均有内容。读给自己听一次。',
    },
    {
      title: '把两条生活动态连起来看',
      href: '#/profile/moments',
      ready: p.moments >= 2,
      action:
        p.moments === 1
          ? '已有一条。再挑另一段日常，例如从完成品换到制作过程，排好首图后加入编排。'
          : '先记一件刚做过的小事，再记一个想留下的瞬间。每条可只配实拍或一句话，加入编排，再从访客视角检查。',
      check: '两条动态已经加入编排。它们可以一直留在自己的工作室。',
    },
  ]
}
function textField(raw: unknown, max: number) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > max)
    return fail(422, '请填写有效文字，并检查字数上限。')
  return redact(raw)
}
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(value)
export const learning = new Hono<Runtime>()
learning.post('/plan', async (c) => {
  const owner = session(c).id
  const b = await object(c)
  const tasks = profileTasks(signals(b.profile))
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
  const drill =
    practices.find((x) => x.status === 'active') ?? practices.find((x) => !x.completions)
  const next = task
    ? { title: task.title, action: task.action, href: task.href }
    : drill
      ? {
          title: drill.title,
          action: drill.skill,
          href: '#/learn/' + drill.id,
        }
      : {
          title: '用自己写的第一句试一次',
          action: '有经过授权的真实素材时，先选一句原话，再到聊天军师里检查自己的草稿。',
          href: '#/analyze/contact',
        }
  return c.json({ tasks, practices, next } satisfies LearningPlan)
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
