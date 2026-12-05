import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Bookmark, Check, Quote } from 'lucide-react'
import type { ChatSeed, MemoryItem } from '../shared/domain'
import { api, Feedback, message } from './ui'
import { ConfirmRemove, useRecords } from './Records'

export function SaveQuote({ quote }: { quote: string }) {
  const [consent, setConsent] = useState(false)
  const [excerpt, setExcerpt] = useState(quote.slice(0, 180))
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const valid = !!excerpt.trim() && quote.includes(excerpt.trim())
  return (
    <details className="writing-workshop save-quote">
      <summary>
        <Bookmark size={16} />
        留到下次聊
      </summary>
      <div className="writing-body">
        {saved ? (
          <>
            <p role="status">
              <Check size={15} />
              这句已存入「已存话题」。
            </p>
            <a className="text-link" href="#/analyze/saved">
              打开已存话题 <ArrowRight size={15} />
            </a>
          </>
        ) : (
          <>
            <label className="field">
              要保存的原文摘录
              <textarea
                maxLength={180}
                rows={2}
                value={excerpt}
                disabled={busy}
                onChange={(e) => {
                  setExcerpt(e.target.value)
                  setConsent(false)
                  setError('')
                }}
              />
            </label>
            {!valid && <small>请保留原句中的一段连续文字。</small>}
            <label className="check-line">
              <input
                type="checkbox"
                checked={consent}
                disabled={busy || !valid}
                onChange={(e) => setConsent(e.target.checked)}
              />
              我已获准保存这句脱敏原文，最多保留 30 天。
            </label>
            <button
              className="button secondary"
              disabled={!valid || !consent || busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  await api('memories', 'POST', { body: excerpt.trim(), kind: 'quote', consent })
                  setSaved(true)
                } catch (e) {
                  setError(message(e))
                } finally {
                  setBusy(false)
                }
              }}
            >
              保存这句话题
            </button>
            <Feedback error={error} />
          </>
        )}
      </div>
    </details>
  )
}

export function SavedTopics({ onChat }: { onChat: (seed: ChatSeed) => void }) {
  const { rows, loading, loadError, refresh } = useRecords<MemoryItem>('memories?kind=quote')
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function useQuote(id: string) {
    const c = new AbortController()
    request.current = c
    setError('')
    setOpening(true)
    try {
      const row = await api<MemoryItem>('memories/' + id, 'GET', undefined, c.signal)
      if (!c.signal.aborted && row.kind === 'quote')
        onChat({ quote: row.body, interests: '', scene: '接住话题' })
    } catch (e) {
      if (!c.signal.aborted) {
        setError(message(e))
        refresh()
      }
    } finally {
      if (!c.signal.aborted) setOpening(false)
    }
  }
  return (
    <section className="paper topic-library">
      <h2>
        <Bookmark size={19} />
        已存话题
      </h2>
      <p className="muted">选一句带回聊天军师，再核对这次想聊的内容。</p>
      <Feedback error={loadError || error} />
      {loading ? (
        <p role="status">正在读取话题…</p>
      ) : loadError ? (
        <button className="text-link" onClick={refresh}>
          重新读取
        </button>
      ) : rows.length ? (
        rows.map((row) => (
          <article className="saved-quote" key={row.id}>
            <Quote size={17} />
            <div>
              <p>{row.body}</p>
              <small>{new Date(row.expires).toLocaleDateString('zh-CN')} 到期</small>
              <div className="minor-actions">
                <button disabled={opening} onClick={() => void useQuote(row.id)}>
                  用这句准备回复 <ArrowRight size={14} />
                </button>
                <ConfirmRemove
                  label="删除话题"
                  onConfirm={async () => {
                    await api('memories/' + row.id, 'DELETE')
                    refresh()
                  }}
                />
              </div>
            </div>
          </article>
        ))
      ) : (
        <div className="empty">
          <Bookmark size={26} />
          <h3>还没有保存的话题</h3>
          <p>在资料分析中选中一句原话，展开「留到下次聊」即可保存。</p>
          <a className="text-link" href="#/analyze/contact">
            去分析资料 <ArrowRight size={15} />
          </a>
        </div>
      )}
    </section>
  )
}
