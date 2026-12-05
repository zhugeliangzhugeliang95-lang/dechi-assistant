import { useEffect, useRef, useState } from 'react'
import { freeScenes } from '../shared/freePractice'
import type { FreeScene, FreeSession, FreeView } from '../shared/freePractice'
import { redact } from '../shared/domain'
import { loadProfile } from './ownProfile'
import { api, Feedback, message, useWorkspace } from './ui'

export function FreeTrainer({ fromPost }: { fromPost: boolean }) {
  const { status } = useWorkspace()
  const [scene, setScene] = useState<FreeScene>(fromPost ? 'myPost' : 'opener')
  const [detail, setDetail] = useState('')
  const [captions, setCaptions] = useState<string[]>([])
  const [run, setRun] = useState<FreeSession | null>(null)
  const [draft, setDraft] = useState('')
  const [consent, setConsent] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [error, setError] = useState('')
  const [statusText, setStatusText] = useState('')
  const [reload, setReload] = useState(0)
  const controller = useRef<AbortController | null>(null)
  const lastOp = useRef<{ version: string; text: string; command: string } | null>(null)
  const signature = JSON.stringify([status?.provider, status?.model, run?.version])
  const live = status?.mode === 'live'
  useEffect(() => {
    const c = new AbortController()
    controller.current = c
    setReady(false)
    setError('')
    api<FreeView>('learning/free', 'GET', undefined, c.signal)
      .then((v) => {
        if (!c.signal.aborted) {
          setRun(v.run)
          setReady(true)
          setConsent('')
          setConfirmClear(false)
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e))
      })
    return () => {
      c.abort()
      controller.current?.abort()
    }
  }, [reload])
  async function act(op: 'start' | 'turn' | 'clear') {
    if (busy || !ready) return
    const c = new AbortController()
    controller.current = c
    setBusy(true)
    setError('')
    setStatusText('')
    let body: Record<string, unknown>
    if (op === 'turn') {
      if (!run || !live || consent !== signature || !draft.trim()) {
        setBusy(false)
        return
      }
      const text = redact(draft.trim())
      if (lastOp.current?.version !== run.version || lastOp.current.text !== text)
        lastOp.current = { version: run.version, text, command: crypto.randomUUID() }
      body = {
        version: run.version,
        command: lastOp.current.command,
        message: text,
        providerConsent: true,
        providerHost: status?.provider,
        providerModel: status?.model,
      }
      setConsent('')
    } else
      body =
        op === 'start'
          ? { scene, detail: redact(detail.trim()), consent: true }
          : { version: run?.version }
    try {
      const v = await api<FreeView>(
        op === 'clear' ? 'learning/free' : 'learning/free/' + op,
        op === 'clear' ? 'DELETE' : 'POST',
        body,
        c.signal,
      )
      if (c.signal.aborted) return
      setRun(v.run)
      setConsent('')
      setConfirmClear(false)
      setDraft('')
      lastOp.current = null
      if (op === 'clear') {
        setDetail('')
        setCaptions([])
        setStatusText('这段自由陪练已清除。')
      }
    } catch (e) {
      if (!c.signal.aborted) setError(message(e))
    } finally {
      if (!c.signal.aborted) setBusy(false)
    }
  }
  async function useMaterial(kind: 'bio' | 'post') {
    setError('')
    setStatusText('')
    try {
      const { record } = await loadProfile()
      const available = record?.profile.moments.map((m) => m.body.trim()).filter(Boolean) || []
      if (kind === 'post' && available.length > 1) {
        setCaptions(available)
        return
      }
      setCaptions([])
      const source = kind === 'bio' ? record?.profile.bio : available[0]
      if (!source) {
        setStatusText(
          kind === 'bio'
            ? '还没有保存简介，可以直接写一个自己的细节。'
            : '还没有保存带配文的动态，可以在下面写一件真事。',
        )
        return
      }
      setDetail(redact(source).slice(0, 160))
      setStatusText('已放进下方输入框。核对并开始后才会保存。')
    } catch (e) {
      setError(message(e))
    }
  }
  return (
    <section className="paper">
      <a className="text-link" href="#/learn">
        返回新手路线
      </a>
      <h2>AI 自由陪练</h2>
      {!live && (
        <p>
          这个工作区没有可用的真实模型。
          {(location.hostname === 'localhost' || location.hostname === '127.0.0.1') &&
            location.port === '4317' && (
              <>
                如果这边已保存资料，可以先到<a href="#/profile/preview">访客预览复制简介</a>，或在
                <a href="#/profile/moments">朋友圈编排复制一条配文</a>。两个工作区分别保存资料，打开后把这句话粘贴到「个人细节」即可。
                <a className="text-link" href={'http://localhost:4319/#/learn/free' + (fromPost ? '/myPost' : '')}>
                  打开本机模型工作台
                </a>
              </>
            )}{' '}
          也可以先练 <a href="#/learn/bookshop">从一条动态开场</a>。
        </p>
      )}
      {!ready && !error && <p role="status">正在读取陪练…</p>}
      {ready && !run && live && (
        <fieldset disabled={busy}>
          <legend>从什么情境开始</legend>
          <label className="field">
            虚构练习场景
            <select value={scene} onChange={(e) => setScene(e.target.value as FreeScene)}>
              {Object.entries(freeScenes).map(([id, v]) => (
                <option key={id} value={id}>
                  {v.title}
                </option>
              ))}
            </select>
          </label>
          <blockquote>{freeScenes[scene].opening}</blockquote>
          <label className="field">
            我愿意带进练习的个人细节{scene === 'myPost' ? '（必填）' : '（选填）'}
            <textarea
              value={detail}
              maxLength={160}
              onChange={(e) => {
                setDetail(e.target.value)
                setStatusText('')
              }}
              placeholder="用自己的话写一句，去掉姓名、联系方式和具体地址。"
            />
          </label>
          <div className="minor-actions">
            <button onClick={() => useMaterial('bio')}>选用我保存的简介</button>
            <button onClick={() => useMaterial('post')}>从我保存的配文中选用</button>
          </div>
          {captions.length > 0 && (
            <label className="field">
              选哪条配文
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value === '') return
                  setDetail(redact(captions[Number(e.target.value)]).slice(0, 160))
                  setCaptions([])
                }}
              >
                <option value="">请选择一条</option>
                {captions.map((v, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {v.slice(0, 50)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>
            开始后，工作区暂存所选细节、最近四轮原文和滚动摘要，最多 24 小时。可以随时结束并清除。
          </p>
          <button
            className="button"
            disabled={busy || (scene === 'myPost' && !detail.trim())}
            onClick={() => act('start')}
          >
            同意暂存，开始自由陪练
          </button>
        </fieldset>
      )}
      {run && (
        <>
          <h3>{freeScenes[run.scene].title}</h3>
          <p>虚构起始素材</p>
          <blockquote>{freeScenes[run.scene].opening}</blockquote>
          {run.detail && <p>我选的细节 · {run.detail}</p>}
          {run.recent.map((turn, i) => (
            <article className="entry" key={run.turns - run.recent.length + i}>
              <strong>第 {run.turns - run.recent.length + i + 1} 轮 · 我写的话</strong>
              <p>{turn.mine}</p>
              {turn.reply ? (
                <>
                  <strong>虚构联系人 · AI 回复</strong>
                  <blockquote>{turn.reply}</blockquote>
                </>
              ) : (
                <p>本轮已按你的意愿结束，未请求模型。</p>
              )}
              <details>
                <summary>看教练反馈</summary>
                {turn.anchor && <p>这轮看的原话 · {turn.anchor}</p>}
                {turn.feedbackSource === 'rule' && <small>工作区规则提示</small>}
                <p>{turn.feedback}</p>
                <p>{turn.next}</p>
              </details>
            </article>
          ))}
          {run.summary && (
            <details>
              <summary>下一轮会带入的摘要</summary>
              <p>{run.summary}</p>
            </details>
          )}
          {run.ended ? (
            <p role="status">这段对话已收尾。可以回看反馈，或清除后开始新情境。</p>
          ) : (
            live && (
              <fieldset disabled={busy}>
                <details key={run.version}>
                  <summary>不知道怎么开口或接话？</summary>
                  <p>{run.recent.at(-1)?.next || freeScenes[run.scene].hint}</p>
                </details>
                <label className="field">
                  {run.turns ? '接下来我想说' : '我写的第一句'}
                  <textarea
                    maxLength={500}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value)
                      setConsent('')
                    }}
                  />
                </label>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={consent === signature}
                    onChange={(e) => setConsent(e.target.checked ? signature : '')}
                  />
                  同意本轮将这句话、起始素材、所选细节、最近四轮对话和摘要交给 {status?.provider}（
                  {status?.model}）。明显跑题时会用同一份上下文重试一次。
                </label>
                <button
                  className="button"
                  disabled={busy || !draft.trim() || consent !== signature}
                  onClick={() => act('turn')}
                >
                  让虚构联系人回应
                </button>
              </fieldset>
            )
          )}
          {busy && <p role="status">正在处理本轮，请稍候…</p>}
          <div className="minor-actions">
            {confirmClear ? (
              <>
                <button disabled={busy} onClick={() => act('clear')}>
                  确认结束并清除
                </button>
                <button onClick={() => setConfirmClear(false)}>取消</button>
              </>
            ) : (
              <button disabled={busy} onClick={() => setConfirmClear(true)}>
                结束并清除这段陪练
              </button>
            )}
          </div>
        </>
      )}
      {run && run.turns > 0 && (
        <p>
          有真实素材时，可以从对方愿意分享的一句原话重新开始。
          <a className="text-link" href="#/analyze/contact">
            准备真实对话
          </a>
        </p>
      )}
      <Feedback error={error} ok={statusText} />
      {error && (
        <button className="text-link" disabled={busy} onClick={() => setReload((n) => n + 1)}>
          重新读取陪练进度
        </button>
      )}
    </section>
  )
}
