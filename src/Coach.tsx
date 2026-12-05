import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ClipboardCopy,
  FileImage,
  Layers2,
  LoaderCircle,
  LockKeyhole,
  MessagesSquare,
  NotebookPen,
  Plus,
  Sparkles,
} from 'lucide-react'
import { redact, scenarios } from '../shared/domain'
import type {
  Advice,
  ChatSeed,
  MemoryItem,
  Observation,
  PreviousExchange,
  Scene,
} from '../shared/domain'
import { api, copyText, Feedback, Gate, message, PageTitle, useWorkspace } from './ui'
import type { ReplyState } from '../shared/learning'
import { OwnDraftReview } from './TextReview'
import { platforms } from './content'
const SafeImport = lazy(() => import('./SafeImport'))

function Evidence({ data }: { data: Observation }) {
  return (
    <section className="paper result-panel" aria-labelledby="evidence-title">
      <h2 id="evidence-title">
        <Layers2 size={20} />
        话题线索
      </h2>
      <div className="evidence">
        {[
          ['可观察的事实', data.facts, 'fact'],
          ['待确认的推测', data.guesses, 'guess'],
          ['仍然未知', data.unknowns, 'unknown'],
          [
            '可能的共同话题',
            data.common.length ? data.common : ['还没有找到双方都提到的话题。'],
            'common',
          ],
        ].map(([label, lines, cls]) => (
          <div key={String(cls)}>
            <h3 className={'evidence-label ' + cls}>{label}</h3>
            <ul>
              {(lines as string[]).map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
function Drafts({ data, nextRound }: { data: Advice; nextRound: (sent: string) => void }) {
  const [selected, setSelected] = useState(-1),
    [draft, setDraft] = useState(''),
    [reviewed, setReviewed] = useState(false)
  const [notice, setNotice] = useState(''),
    [error, setError] = useState('')
  return (
    <section className="paper result-panel">
      <div className="panel-title">
        <h2>
          <MessagesSquare size={20} />
          {data.pause ? '给彼此留出空间' : '三种回复思路'}
        </h2>
        <span className="pill">
          {data.mode === 'live' ? '模型生成' : data.mode === 'boundary' ? '意愿提醒' : '规则演示'}
        </span>
      </div>
      <p className="lead">{data.situation}</p>
      {!data.pause && (
        <div className="option-list" role="group" aria-label="选择回复草稿">
          {data.choices.map((v, i) => (
            <button
              key={i}
              className={'reply-option ' + (selected === i ? 'active' : '')}
              aria-pressed={selected === i}
              onClick={() => {
                setSelected(i)
                setDraft(v.text)
                setReviewed(false)
                setNotice('')
                setError('')
              }}
            >
              <span className="reply-label">
                <span>{v.label}</span>
                {selected === i ? <Check size={17} /> : <Plus size={16} />}
              </span>
              <strong>{v.text}</strong>
              <small>{v.reason}</small>
            </button>
          ))}
        </div>
      )}
      <div className="inline-note">
        <ArrowRight size={17} />
        <div>
          <strong>下一步</strong>
          <p>{data.next}</p>
        </div>
      </div>
      {selected >= 0 && (
        <div className="review-box">
          <label className="field">
            改成我的口吻
            <textarea
              maxLength={500}
              rows={3}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                setReviewed(false)
                setNotice('')
              }}
            />
          </label>
          <label className="check-line">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            我已核对这条回复里的喜好、经历和约定，会自行决定是否发送。
          </label>
          <button
            className="button"
            disabled={!reviewed || !draft.trim()}
            onClick={async () => {
              try {
                await copyText(draft)
                setNotice('已复制。可以回到原应用，手动决定是否发送。')
                setError('')
              } catch (e) {
                setError(message(e))
              }
            }}
          >
            <ClipboardCopy size={16} />
            复制这条回复
          </button>
          <Feedback error={error} ok={notice} />
          {reviewed && draft.trim() && (
            <div className="minor-actions">
              <button onClick={() => nextRound(draft.trim())}>
                我已手动发送，准备下一轮 <ArrowRight size={15} />
              </button>
              <a href="#/dates">双方已约好，记下安排</a>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
function CoachWork({
  start,
  platform,
  seed,
}: {
  start: string
  platform?: string
  seed?: ChatSeed | null
}) {
  const { status } = useWorkspace()
  const [scene, setScene] = useState<Scene>(
    seed?.scene ?? (start === 'new' ? '初次开场' : '接住话题'),
  )
  const [replyState, setReplyState] = useState<ReplyState>('open')
  const [previous, setPrevious] = useState<PreviousExchange | null>(null)
  const [usePrevious, setUsePrevious] = useState(false)
  const [text, setText] = useState(
      seed ? [...new Set([seed.quote, ...(seed.statements || [])])].join('\n') : '',
    ),
    [interests, setInterests] = useState(seed?.interests || ''),
    [authorized, setAuthorized] = useState(false),
    [send, setSend] = useState(false)
  const [memories, setMemories] = useState<MemoryItem[]>([]),
    [memoryId, setMemoryId] = useState(''),
    [memoryError, setMemoryError] = useState(''),
    [reload, setReload] = useState(0)
  const [showImport, setShowImport] = useState(false),
    [observation, setObservation] = useState<Observation | null>(null),
    [advice, setAdvice] = useState<Advice | null>(null)
  const [cancelled, setCancelled] = useState(false)
  const [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [version, setVersion] = useState(0)
  const results = useRef<HTMLDivElement>(null),
    current = useRef<AbortController | null>(null),
    form = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const c = new AbortController()
    api<MemoryItem[]>('memories', 'GET', undefined, c.signal)
      .then((m) => {
        setMemories(m)
        setMemoryError('')
      })
      .catch((e) => {
        if (!c.signal.aborted) setMemoryError(message(e))
      })
    return () => c.abort()
  }, [reload])
  useEffect(
    () => () => {
      current.current?.abort()
    },
    [],
  )
  function invalidate(renew = false) {
    setCancelled(false)
    setObservation(null)
    setAdvice(null)
    setError('')
    setSend(false)
    if (renew) setAuthorized(false)
  }
  function putText(v: string) {
    setText(v)
    invalidate(true)
  }
  async function run(kind: 'analyze' | 'coach') {
    if (!authorized || (!text.trim() && replyState === 'open') || busy) return
    const c = new AbortController()
    current.current = c
    setBusy(kind)
    setCancelled(false)
    setError('')
    setAdvice(null)
    const clean = redact(text),
      own = redact(interests)
    setText(clean)
    setInterests(own)
    const input = {
      content: clean,
      replyState,
      interests: own,
      scene,
      memoryId,
      authorized,
      providerConsent: send,
      providerHost: status?.provider,
      providerModel: status?.model,
    }
    if (kind === 'coach' && status?.mode === 'live') setSend(false)
    try {
      const evidence = await api<Observation>('observations', 'POST', input, c.signal)
      if (c.signal.aborted) return
      setObservation(evidence)
      if (kind === 'coach') {
        const v = await api<Advice>(
          'coach',
          'POST',
          { ...input, ...(usePrevious && previous ? { previous } : {}) },
          c.signal,
        )
        if (c.signal.aborted) return
        setAdvice(v)
        setVersion((x) => x + 1)
        setSend(false)
      }
      requestAnimationFrame(() => {
        results.current?.focus({ preventScroll: true })
        results.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      })
    } catch (e) {
      if (!c.signal.aborted) setError(message(e))
    } finally {
      if (!c.signal.aborted) setBusy('')
    }
  }
  function nextRound(sent: string) {
    setPrevious({ source: redact(text), sent: redact(sent) })
    setUsePrevious(false)
    setReplyState('open')
    setScene('接住话题')
    setMemoryId('')
    putText('')
    requestAnimationFrame(() => {
      form.current?.focus()
      form.current?.scrollIntoView({ block: 'center' })
    })
  }
  const platformName = platforms.find((p) => p.id === platform)?.name
  return (
    <div className="coach-layout">
      <div>
        <section className="paper">
          <div className="panel-title">
            <h2>
              <NotebookPen size={19} />
              准备对话
            </h2>
            <span className="pill">
              {platformName ||
                (start === 'new' ? '认识新人' : start === 'contact' ? '已有联系人' : '手动练习')}
            </span>
          </div>
          <fieldset disabled={!!busy}>
            <legend className="sr-only">对话设置</legend>
            <div className="field">
              <span>这次想做什么</span>
              <div className="choices">
                {scenarios.map((s) => (
                  <button
                    type="button"
                    key={s}
                    className={s === scene ? 'selected' : ''}
                    aria-pressed={s === scene}
                    onClick={() => {
                      setScene(s)
                      invalidate()
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <div className="label-line">
                <label htmlFor="coach-text">对话或主页文字</label>
                <button
                  className="text-link"
                  type="button"
                  onClick={() => {
                    putText('对方：周末去了家新开的书店，靠窗的位置很适合看书。')
                    setInterests('我喜欢逛书店，也喜欢阅读。')
                    form.current?.focus()
                  }}
                >
                  填入虚构示例
                </button>
              </div>
              {previous && (
                <div className="previous-message">
                  <small>上一轮的素材</small>
                  <p>{previous.source}</p>
                  <small>我上一句手动发了</small>
                  <p>{previous.sent}</p>
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={usePrevious}
                      onChange={(e) => {
                        setUsePrevious(e.target.checked)
                        invalidate(true)
                      }}
                    />
                    这次生成时引用上一轮
                  </label>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      setPrevious(null)
                      setUsePrevious(false)
                      invalidate(true)
                    }}
                  >
                    清除上一轮
                  </button>
                  <strong>接下来填入对方的新回复</strong>
                </div>
              )}
              <textarea
                ref={form}
                id="coach-text"
                rows={4}
                maxLength={1600}
                value={text}
                autoComplete="off"
                placeholder="用化名称呼彼此，写下对方主动分享的原话或上下文…"
                onChange={(e) => putText(e.target.value)}
              />
              <small>{text.length} / 1600 字 · 提交前请移除姓名、地址和账号。</small>
            </div>
            <button
              type="button"
              className="import-toggle"
              aria-expanded={showImport}
              onClick={() => setShowImport(!showImport)}
            >
              <FileImage size={18} />
              {showImport ? '收起素材导入' : '从已授权的截图或文字导入'}
              <span aria-hidden="true">{showImport ? '−' : '+'}</span>
            </button>
            {showImport && (
              <Suspense fallback={<p role="status">正在打开导入工具…</p>}>
                <SafeImport
                  onUse={(v) => {
                    putText(v)
                    setShowImport(false)
                    requestAnimationFrame(() => form.current?.focus())
                  }}
                />
              </Suspense>
            )}
            <label className="field">
              我自己的兴趣 <em>选填</em>
              <input
                value={interests}
                maxLength={180}
                onChange={(e) => {
                  setInterests(e.target.value)
                  invalidate(true)
                }}
                placeholder="例如，我也爱看书，偶尔拍胶片"
              />
            </label>
            <label className="field">
              现在的对话状态
              <select
                value={replyState}
                onChange={(e) => {
                  setReplyState(e.target.value as ReplyState)
                  invalidate(true)
                }}
              >
                <option value="open">正在交流或准备开场</option>
                <option value="busy">对方说现在要忙</option>
                <option value="silent">发出后尚未收到回复</option>
                <option value="noInvite">对方婉拒这次邀约</option>
                <option value="declined">对方明确希望停止联系</option>
              </select>
            </label>
            {memories.length > 0 && (
              <label className="field">
                本次引用的背景 <em>选填</em>
                <select
                  value={memoryId}
                  onChange={(e) => {
                    setMemoryId(e.target.value)
                    invalidate(true)
                  }}
                >
                  <option value="">不引用记忆</option>
                  {memories.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.body}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {memoryError && (
              <div>
                <Feedback error={memoryError} />
                <button className="text-link" type="button" onClick={() => setReload((x) => x + 1)}>
                  重新读取记忆
                </button>
              </div>
            )}
            <label className="check-line">
              <input
                type="checkbox"
                checked={authorized}
                onChange={(e) => {
                  setAuthorized(e.target.checked)
                  setSend(false)
                  setAdvice(null)
                  setObservation(null)
                }}
              />
              我有权使用这些文字，已核对并移除可识别个人的信息。
            </label>
            <OwnDraftReview
              key={JSON.stringify([text, replyState])}
              source={text}
              state={replyState}
              authorized={authorized}
              nextRound={nextRound}
            />
            {replyState === 'open' && status?.mode === 'live' && (
              <label className="check-line">
                <input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} />
                同意本次将这些文字和选中的背景发送至 {status.provider}（{status.model}）。
              </label>
            )}
            <div className="form-actions">
              <button
                className="button"
                disabled={
                  !authorized ||
                  (!text.trim() && replyState === 'open') ||
                  !!busy ||
                  (replyState === 'open' && status?.mode === 'unavailable') ||
                  (replyState === 'open' && status?.mode === 'live' && !send)
                }
                onClick={() => void run('coach')}
              >
                {busy === 'coach' ? (
                  <LoaderCircle className="spin" size={17} />
                ) : (
                  <Sparkles size={17} />
                )}{' '}
                {busy === 'coach'
                  ? '正在整理…'
                  : replyState === 'open'
                    ? '生成三条建议'
                    : '查看这一步怎么做'}
              </button>
              <button
                className="button secondary"
                disabled={!authorized || !text.trim() || !!busy}
                onClick={() => void run('analyze')}
              >
                {busy === 'analyze' ? '正在整理…' : '仅分析话题'}
              </button>
            </div>
          </fieldset>
          {busy === 'coach' && replyState === 'open' && status?.mode === 'live' && (
            <div className="pending">
              <p role="status">模型正在生成，请保留这个页面。较大的本机模型可能需要一至两分钟。</p>
              <button
                className="text-link"
                onClick={() => {
                  current.current?.abort()
                  setBusy('')
                  setSend(false)
                  setCancelled(true)
                }}
              >
                取消本次等待
              </button>
            </div>
          )}
          <Feedback error={error} ok={cancelled ? '已取消本次等待，原文仍在此页。' : ''} />
        </section>
        <div ref={results} tabIndex={-1} className="results">
          {advice && <Drafts key={version} data={advice} nextRound={nextRound} />}{' '}
          {observation && <Evidence data={observation} />}
        </div>
      </div>
      <aside className="context-aside">
        <span className="tool-icon coral">
          <MessagesSquare size={21} />
        </span>
        <h2>
          {status?.mode === 'live'
            ? '模型辅助模式'
            : status?.mode === 'unavailable'
              ? '模型配置待补全'
              : '当前为规则演示'}
        </h2>
        <p>
          {status?.mode === 'live'
            ? '每次生成前都可以查看并授权本次模型请求。'
            : status?.mode === 'unavailable'
              ? '请在服务端补全地址、模型和密钥。话题分析仍可使用。'
              : '建议由内置规则生成。此模式下，对话只提交给当前工作区服务。'}
        </p>
        <hr />
        <h3>
          <LockKeyhole size={15} />
          上下文记忆
        </h3>
        <p>只在你主动保存并为本次选中时引用。离开此页会清除原文和回复草稿。</p>
        <a className="text-link" href="#/settings">
          管理记忆
          <ArrowRight size={14} />
        </a>
      </aside>
    </div>
  )
}
export default function Coach({
  start = '',
  platform,
  seed,
}: {
  start?: string
  platform?: string
  seed?: ChatSeed | null
}) {
  return (
    <>
      <PageTitle
        title="聊天军师"
        desc={
          seed
            ? '已经带入你选中的原句。核对素材后，挑一条改成自己的说法。'
            : '可以从对方的一句原话开始，或先去资料分析里找话题。'
        }
      />
      {!seed && (
        <a className="text-link coach-bridge" href="#/analyze/contact">
          先分析对方分享的资料 <ArrowRight size={15} />
        </a>
      )}
      <Gate>
        <CoachWork start={start} platform={platform} seed={seed} />
      </Gate>
    </>
  )
}
