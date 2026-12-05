import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  FileImage,
  ListChecks,
  MessageCircle,
  Quote,
  ScanText,
  Search,
  UserRound,
} from 'lucide-react'
import type { ChatSeed, Observation } from '../shared/domain'
import { redact } from '../shared/domain'
import { api, Feedback, Gate, message, PageTitle } from './ui'
import { SaveQuote, SavedTopics } from './SavedTopics'
import { loadProfile } from './ownProfile'
const PhotoObservation = lazy(() => import('./PhotoObservation'))
const SafeImport = lazy(() => import('./SafeImport'))
type Source = '主页或朋友圈' | '已有对话'
const examples: Record<Source, string> = {
  主页或朋友圈:
    '对方：这周第一次参加社区夜跑，跑完三公里。\n对方：顺路去了一家独立书店，靠窗的位置很舒服。',
  已有对话:
    '对方：周末我去逛了书店。\n我：你平时也看书吗？\n对方：最近在读一本摄影集，里面全是街角的小店。',
}
function AnalysisForm({ onChat, initial }: { onChat: (v: ChatSeed) => void; initial: Source }) {
  const [source, setSource] = useState<Source>(initial),
    [content, setContent] = useState(''),
    [own, setOwn] = useState('')
  const [consent, setConsent] = useState(false),
    [importing, setImporting] = useState(false),
    [viewPhoto, setViewPhoto] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [note, setNote] = useState('')
  const [result, setResult] = useState<Observation | null>(null),
    [lead, setLead] = useState(0)
  const [chosenReports, setChosenReports] = useState<string[]>([])
  const request = useRef<AbortController | null>(null),
    output = useRef<HTMLDivElement>(null)
  useEffect(() => () => request.current?.abort(), [])
  function clearAnalysis() {
    setResult(null)
    setLead(0)
    setChosenReports([])
  }
  function invalidate() {
    clearAnalysis()
    setConsent(false)
    setError('')
    setNote('')
  }
  async function analyze() {
    if (!consent || !content.trim() || busy) return
    setBusy(true)
    setError('')
    clearAnalysis()
    const c = new AbortController()
    request.current = c
    const clean = redact(content),
      interests = redact(own)
    setContent(clean)
    setOwn(interests)
    try {
      const res = await api<Observation>(
        'observations',
        'POST',
        { content: clean, interests, authorized: true },
        c.signal,
      )
      if (c.signal.aborted) return
      setResult(res)
      requestAnimationFrame(() => {
        output.current?.focus({ preventScroll: true })
        output.current?.scrollIntoView({ block: 'start' })
      })
    } catch (e) {
      if (!c.signal.aborted) setError(message(e))
    } finally {
      if (!c.signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="analysis-layout">
      <section className="studio-editor">
        <div className="section-heading">
          <div>
            <h2>对方主动分享了什么？</h2>
            <p>从一小段话开始。标出“我”和“对方”，可以更准确地找到对方的原句。</p>
          </div>
          <ScanText />
        </div>
        <fieldset disabled={busy}>
          <div className="view-switch analysis-source">
            {(Object.keys(examples) as Source[]).map((s) => (
              <button
                key={s}
                aria-pressed={source === s}
                onClick={() => {
                  setSource(s)
                  setViewPhoto(false)
                  setImporting(false)
                  invalidate()
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <label className="field">
            已获授权的原文
            <textarea
              value={content}
              rows={5}
              maxLength={1600}
              onChange={(e) => {
                setContent(e.target.value)
                invalidate()
              }}
              placeholder="隐去姓名和账号，粘贴对方说过的几句原话。"
            />
          </label>
          <div className="minor-actions">
            <button
              onClick={() => {
                setViewPhoto(false)
                setImporting(!importing)
              }}
            >
              <FileImage size={16} />
              从截图识别文字
            </button>
            <button
              onClick={() => {
                setImporting(false)
                setViewPhoto(!viewPhoto)
              }}
            >
              <FileImage size={16} />
              看无字照片
            </button>
            <button
              onClick={() => {
                setContent(examples[source])
                setOwn('阅读、摄影')
                invalidate()
              }}
            >
              试用虚构素材
            </button>
          </div>
          {viewPhoto && (
            <Suspense fallback={<p>正在打开照片观察…</p>}>
              <PhotoObservation
                onClose={() => setViewPhoto(false)}
                onUse={(v) => {
                  const combined = [content.trim(), v].filter(Boolean).join('\n')
                  if (combined.length > 1600) {
                    setError('加入后会超过 1600 字，请先精简上方素材。')
                    return
                  }
                  setContent(combined)
                  setViewPhoto(false)
                  invalidate()
                }}
              />
            </Suspense>
          )}
          {importing && (
            <Suspense fallback={<p>正在打开本机识别…</p>}>
              <SafeImport
                onUse={(v) => {
                  setContent(v)
                  setImporting(false)
                  invalidate()
                }}
              />
            </Suspense>
          )}
          <label className="field">
            我自己的兴趣
            <input
              maxLength={180}
              value={own}
              onChange={(e) => {
                setOwn(e.target.value)
                invalidate()
              }}
              placeholder="用于找重合的话题，可留空"
            />
          </label>
          <button
            className="text-link"
            onClick={async () => {
              try {
                const r = await loadProfile()
                if (r.record?.profile.interests) {
                  setOwn(r.record.profile.interests)
                  invalidate()
                  setNote('已引用自己主页里的兴趣，可在上方修改。')
                } else setNote('这台浏览器还没有保存个人兴趣。')
              } catch (e) {
                setError(message(e))
              }
            }}
          >
            <UserRound size={14} />
            从我保存的主页带入兴趣
          </button>
          <label className="check-line">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked)
                clearAnalysis()
              }}
            />
            我已取得对方同意，并核对了脱敏后的原文。
          </label>
          <button
            className="button"
            disabled={!content.trim() || !consent || busy}
            onClick={analyze}
          >
            <Search size={16} />
            {busy ? '正在分析…' : '分析这份资料'}
          </button>
        </fieldset>
        <Feedback error={error} ok={note} />
      </section>
      <div ref={output} tabIndex={-1} className="analysis-output">
        {!result ? (
          <section className="empty-evidence">
            <ScanText size={30} />
            <h2>分析结果</h2>
            <p>原文、可能的共同话题和仍需确认的内容会出现在这里。</p>
          </section>
        ) : (
          <>
            <section className="evidence-block">
              <div className="panel-title">
                <h2>
                  <Quote size={18} />
                  可观察的事实
                </h2>
                <small>来自原文</small>
              </div>
              {result.facts.map((q) => (
                <blockquote key={q}>{q}</blockquote>
              ))}
              {result.selfReports?.length > 0 && (
                <>
                  <h3>对方的明确自述</h3>
                  <p>勾选后才会把原话一同带进聊天。</p>
                  {result.selfReports.map((x) => (
                    <label className="check-line" key={x.quote}>
                      <input
                        type="checkbox"
                        checked={chosenReports.includes(x.quote)}
                        onChange={(e) =>
                          setChosenReports(
                            e.target.checked
                              ? [...chosenReports, x.quote]
                              : chosenReports.filter((q) => q !== x.quote),
                          )
                        }
                      />
                      <span>
                        <strong>{x.label}</strong>　{x.quote}
                      </span>
                    </label>
                  ))}
                </>
              )}
            </section>
            <section className="evidence-block">
              <h2>推测与未知</h2>
              <ul>
                {result.guesses.map((x) => (
                  <li key={x}>
                    <b>待确认</b>
                    {x}
                  </li>
                ))}
                {result.unknowns.map((x) => (
                  <li key={x}>
                    <b>未知</b>
                    {x}
                  </li>
                ))}
              </ul>
            </section>
            <section className="evidence-block">
              <h2>
                <ListChecks size={18} />
                选一句作为聊天起点
              </h2>
              {result.pause ? (
                <p>{result.pauseReason || '这一轮先给对方留出空间。'}</p>
              ) : result.leads.length ? (
                <>
                  <div className="lead-options">
                    {result.leads.map((l, i) => (
                      <button key={i} aria-pressed={lead === i} onClick={() => setLead(i)}>
                        <span>
                          {lead === i ? <Check size={16} /> : <MessageCircle size={16} />}
                          <strong>{l.topic}</strong>
                          {l.shared && <em>和我的兴趣有重合</em>}
                        </span>
                        <q>{l.quote}</q>
                      </button>
                    ))}
                  </div>
                  <button
                    className="button"
                    onClick={() => {
                      const selected = result.leads[lead]
                      onChat({
                        quote: selected.quote,
                        interests: own,
                        statements: chosenReports,
                        scene: source === '已有对话' ? '接住话题' : '初次开场',
                      })
                    }}
                  >
                    从这句准备回复 <ArrowRight size={15} />
                  </button>
                  <SaveQuote key={result.leads[lead].quote} quote={result.leads[lead].quote} />
                </>
              ) : (
                <p>这段话没有适合继续展开的线索。可以换一段对方愿意分享的内容。</p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
export default function Analyze({
  start,
  onChat,
}: {
  start: string
  onChat: (v: ChatSeed) => void
}) {
  return (
    <>
      <PageTitle title="资料分析" desc="先看看对方确实说过什么，再决定聊哪一句。" />
      <nav className="view-switch topic-nav" aria-label="资料和话题">
        <a
          href={start === 'saved' ? '#/analyze/contact' : window.location.hash || '#/analyze'}
          aria-current={start !== 'saved' ? 'page' : undefined}
        >
          分析素材
        </a>
        <a href="#/analyze/saved" aria-current={start === 'saved' ? 'page' : undefined}>
          已存话题
        </a>
      </nav>
      <Gate>
        {start === 'saved' ? (
          <SavedTopics onChat={onChat} />
        ) : (
          <AnalysisForm
            initial={start === 'contact' ? '已有对话' : '主页或朋友圈'}
            onChat={onChat}
          />
        )}
      </Gate>
    </>
  )
}
