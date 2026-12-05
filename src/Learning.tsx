import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import type { LearningPlan, PracticeAction, PracticeView, ProfileSignals } from '../shared/learning'
import { blankProfile, interestList, loadProfile } from './ownProfile'
import { api, Feedback, Gate, message, PageTitle } from './ui'

function Roadmap() {
  const [plan, setPlan] = useState<LearningPlan | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    async function read() {
      const { record } = await loadProfile(c.signal)
      const p = record?.profile || blankProfile()
      const profile: ProfileSignals = {
        portrait: !!p.photos[0],
        activityPhoto: !!p.photos[2],
        hasName: !!p.name.trim(),
        hasBio: !!p.bio.trim(),
        hasInterest: !!interestList(p.interests).length,
        hasConversationHook: !!p.intention.trim(),
        outfitPieces: p.wardrobe.filter((v, i) => v.trim() || p.wardrobePhotos[i]).length,
        moments: p.moments.length,
      }
      const next = await api<LearningPlan>('learning/plan', 'POST', { profile }, c.signal)
      if (!c.signal.aborted) setPlan(next)
    }
    setError('')
    void read().catch((e) => {
      if (!c.signal.aborted) setError(message(e))
    })
    return () => c.abort()
  }, [attempt])
  if (!plan)
    return error ? (
      <>
        <Feedback error={error} />
        <button className="button secondary" onClick={() => setAttempt((n) => n + 1)}>
          重新读取路线
        </button>
      </>
    ) : (
      <p role="status">正在读取主页完成项与练习进度…</p>
    )
  return (
    <div className="settings-stack">
      <section className="paper">
        <h2>下一步 · {plan.next.title}</h2>
        <p>{plan.next.action}</p>
        <a className="button" href={plan.next.href}>
          开始这一步 <ArrowRight size={16} />
        </a>
      </section>
      <section className="paper">
        <h2>准备自己的主页</h2>
        <p className="muted">回到工作室点「保存到本机」，这里会更新。后端只读取完成项与数量。</p>
        <ol className="steps">
          {plan.tasks.map((t) => (
            <li key={t.title}>
              <strong>
                {t.title} · {t.ready ? '素材已备' : '待准备'}
              </strong>
              <p>{t.action}</p>
              <small>{t.check}</small>
              <div>
                <a className="text-link" href={t.href}>
                  打开对应步骤 <ArrowRight size={14} />
                </a>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="paper">
        <h2>先在虚构对话里练习</h2>
        <p className="muted">随时可以先练。对方的台词来自教学脚本，反馈由本地规则给出。</p>
        {plan.practices.map((t) => (
          <article className="entry" key={t.id}>
            <h3>{t.title}</h3>
            <p>{t.skill}</p>
            <a className="text-link" href={'#/learn/' + t.id}>
              {t.status === 'active'
                ? '继续练习'
                : t.status === 'complete'
                  ? '查看练习回顾'
                  : '打开练习'}{' '}
              <ArrowRight size={14} />
            </a>
          </article>
        ))}
      </section>
    </div>
  )
}

function Practice({ id }: { id: string }) {
  const path = 'learning/practice/' + encodeURIComponent(id)
  const [run, setRun] = useState<PracticeView | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const current = useRef<AbortController | null>(null)
  const command = useRef<{ key: string; id: string } | null>(null)
  useEffect(() => {
    const c = new AbortController()
    current.current = c
    setBusy(true)
    setError('')
    api<PracticeView>(path, 'GET', undefined, c.signal)
      .then((r) => {
        if (!c.signal.aborted) {
          setRun(r)
          setDraft('')
          setDeleting(false)
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e))
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false)
      })
    return () => {
      c.abort()
      current.current?.abort()
    }
  }, [path, attempt])
  async function act(op: 'start' | 'turn' | 'restart' | 'clear', action?: PracticeAction) {
    if (!run || busy) return
    setBusy(true)
    setError('')
    const key = JSON.stringify([op, run.version, action, action === 'write' ? draft : ''])
    if (command.current?.key !== key) command.current = { key, id: crypto.randomUUID() }
    const body = {
      version: run.version,
      command: command.current.id,
      ...(op === 'start' ? { consent: true } : {}),
      action,
      draft: action === 'write' ? draft : undefined,
    }
    const c = new AbortController()
    current.current = c
    try {
      const r = await api<PracticeView>(
        op === 'clear' ? path : path + '/' + op,
        op === 'clear' ? 'DELETE' : 'POST',
        body,
        c.signal,
      )
      if (c.signal.aborted) return
      setRun(r)
      setDeleting(false)
      command.current = null
      if (op !== 'turn' || r.last?.advanced) setDraft('')
    } catch (e) {
      if (!c.signal.aborted) setError(message(e))
    } finally {
      if (!c.signal.aborted) setBusy(false)
    }
  }
  const previous = run?.last
  return (
    <section className="paper">
      <a className="text-link" href="#/learn">
        返回新手路线
      </a>
      {run && (
        <>
          <h2>{run.track.title}</h2>
          <p>{run.track.skill}</p>
          {!run.version && (
            <>
              <p className="muted">工作区只保存练到哪一步和教学反馈，练习原文随页面清除。</p>
              <button className="button" disabled={busy} onClick={() => act('start')}>
                保存进度并开始练习
              </button>
            </>
          )}
          {previous && (
            <div className="inline-note" role="status">
              <div>
                <small>刚才练的内容 · {previous.task}</small>
                <h3>{previous.feedback.title}</h3>
                <p>{previous.feedback.reason}</p>
                <p>{previous.feedback.tryNext}</p>
              </div>
            </div>
          )}
          {run.prompt && (
            <fieldset disabled={busy}>
              <legend>
                虚构练习 · 第 {run.step} / {run.total} 回合
              </legend>
              <p className="muted">{run.prompt.speaker}</p>
              <blockquote>{run.prompt.line}</blockquote>
              <label className="field">
                {run.prompt.task}
                <textarea
                  rows={3}
                  maxLength={500}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="像发消息一样写。不想发时，可在下方选择行动。"
                />
              </label>
              <details key={run.step}>
                <summary>不知道怎么写？看一个提示</summary>
                <p>{run.prompt.hint}</p>
                <p>示例　{run.prompt.example}</p>
              </details>
              <div className="form-actions">
                <button
                  className="button"
                  disabled={!draft.trim()}
                  onClick={() => act('turn', 'write')}
                >
                  试试这句话
                </button>
                <button className="button secondary" onClick={() => act('turn', 'wait')}>
                  先等回复
                </button>
                <button className="button secondary" onClick={() => act('turn', 'end')}>
                  结束交流
                </button>
              </div>
            </fieldset>
          )}
          {run.track.status === 'complete' && (
            <>
              <h3>这组练习已完成</h3>
              {run.recap.length > 0 && (
                <>
                  <h4>下次遇到类似情况</h4>
                  <ul>
                    {run.recap.map((r) => (
                      <li key={r.task}>
                        <strong>{r.task}</strong>
                        <p>
                          {r.revisions ? '这一步你调整过。' : ''}
                          {r.reminder}
                        </p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="form-actions">
                <a className="button" href="#/learn">
                  回到路线，查看下一步
                </a>
                <button className="button secondary" disabled={busy} onClick={() => act('restart')}>
                  再练一次
                </button>
              </div>
            </>
          )}
          {run.version && (
            <div className="minor-actions">
              {deleting ? (
                <>
                  <button disabled={busy} onClick={() => act('clear')}>
                    确认清除这项进度
                  </button>
                  <button disabled={busy} onClick={() => setDeleting(false)}>
                    取消
                  </button>
                </>
              ) : (
                <button disabled={busy} onClick={() => setDeleting(true)}>
                  清除这项练习进度
                </button>
              )}
            </div>
          )}
        </>
      )}
      {!run && busy && <p role="status">正在读取练习…</p>}
      <Feedback error={error} />
      {error && (
        <button className="text-link" disabled={busy} onClick={() => setAttempt((n) => n + 1)}>
          重新读取当前进度
        </button>
      )}
    </section>
  )
}
export default function Learning({ id }: { id: string }) {
  return (
    <>
      <PageTitle title="新手路线" desc="从准备自己的主页，到写出第一条消息，再练习接话和收尾。" />
      <Gate>{id ? <Practice key={id} id={id} /> : <Roadmap />}</Gate>
    </>
  )
}
