import { useEffect, useRef, useState } from 'react'
import type { BioReview, DraftFeedback, ReplyState } from '../shared/learning'
import { redact } from '../shared/domain'
import { api, copyText, Feedback, message } from './ui'

export function useReview<T>() {
  const [result, setResult] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  function clear() {
    active.current?.abort()
    setResult(null)
    setError('')
    setPending(false)
  }
  async function review(path: string, body: Record<string, unknown>) {
    clear()
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    try {
      const data = await api<T>('learning/' + path, 'POST', body, controller.signal)
      if (!controller.signal.aborted) setResult(data)
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e))
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }
  return { result, error, pending, review, clear }
}

export function BioCheck({
  bio,
  interests,
  hook,
}: {
  bio: string
  interests: string
  hook: string
}) {
  const { result, error, pending, review } = useReview<BioReview>()
  return (
    <div className="review-box">
      <p>想知道别人能从哪里接话？点击后，工作区会用规则检查这三栏文字。照片和昵称留在本机。</p>
      <button
        type="button"
        className="button secondary"
        disabled={pending || ![bio, interests, hook].some((s) => s.trim())}
        onClick={() =>
          review('bio-review', {
            authorized: true,
            bio: redact(bio),
            interests: redact(interests),
            hook: redact(hook),
          })
        }
      >
        {pending ? '正在检查…' : '检查我的简介'}
      </button>
      {result && (
        <div role="status">
          <ul>
            {result.checks.map((c) => (
              <li key={c.title}>
                <strong>
                  {c.title} · {c.found ? '找到线索' : '可以再补一点'}
                </strong>
                <p>{c.suggestion}</p>
              </li>
            ))}
          </ul>
          <strong>先做这一件</strong>
          <p>{result.next}</p>
        </div>
      )}
      <Feedback error={error} />
    </div>
  )
}
export function OwnDraftReview({
  source,
  state,
  authorized,
  nextRound,
}: {
  source: string
  state: ReplyState
  authorized: boolean
  nextRound: (sent: string) => void
}) {
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const { result, error, pending, review, clear } = useReview<DraftFeedback>()
  useEffect(() => {
    if (!authorized) {
      clear()
      setNotice('')
    }
  }, [authorized])
  return (
    <details className="review-box">
      <summary>自己先写一句，请教练看看</summary>
      <p>先用自己的口吻回应。检查只使用上方原话、对话状态和这句草稿，由工作区规则即时反馈。</p>
      <label className="field">
        我想手动发的话
        <textarea
          maxLength={500}
          rows={3}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            clear()
            setNotice('')
          }}
        />
      </label>
      <button
        type="button"
        className="button secondary"
        disabled={!authorized || (!source.trim() && state === 'open') || !draft.trim() || pending}
        onClick={() => {
          setNotice('')
          void review('review', { authorized, source: redact(source), state, draft: redact(draft) })
        }}
      >
        {pending ? '正在检查…' : '检查我的草稿'}
      </button>
      {authorized && result && (
        <div role="status">
          <h3>{result.title}</h3>
          <p>{result.reason}</p>
          <p>{result.tryNext}</p>
          {result.outcome === 'ready' && (
            <>
              <button
                type="button"
                className="text-link"
                onClick={async () => {
                  try {
                    await copyText(draft.trim())
                    setNotice('已复制，回到原应用由你手动发送。')
                  } catch (e) {
                    setNotice(message(e))
                  }
                }}
              >
                我已核对，复制自己的草稿
              </button>
              {state === 'open' && (
                <div className="minor-actions">
                  <button type="button" onClick={() => nextRound(draft.trim())}>
                    我已手动发出这句，准备下一轮
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
      <Feedback error={error} ok={notice} />
    </details>
  )
}
