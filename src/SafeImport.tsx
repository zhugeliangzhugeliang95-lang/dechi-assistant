import { useEffect, useId, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { checkedImage, MAX_CONTEXT_LENGTH, redactedText } from './ocrPrivacy'

type Job = { worker: Worker; timeout: ReturnType<typeof setTimeout> }
type Result =
  { kind: 'progress'; percent: number } | { kind: 'done'; text: string } | { kind: 'error' }
const OCR_FAILURE = '本机识别未完成。可换一张清晰的小截图重试，或直接粘贴文字。'

export default function SafeImport({ onUse }: { onUse: (text: string) => void }) {
  const id = useId()
  const editor = useRef<HTMLTextAreaElement>(null)
  const reviewTitle = useRef<HTMLHeadingElement>(null)
  const activeJob = useRef<Job | null>(null)
  const generation = useRef(0)
  const [authorized, setAuthorized] = useState(false)
  const [language, setLanguage] = useState('chi_sim')
  const [draft, setDraft] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [approved, setApproved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [percent, setPercent] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function stopJob() {
    generation.current += 1
    if (!activeJob.current) return
    clearTimeout(activeJob.current.timeout)
    activeJob.current.worker.terminate()
    activeJob.current = null
  }

  useEffect(() => () => stopJob(), [])
  useEffect(() => {
    if (reviewing) reviewTitle.current?.focus()
  }, [reviewing])

  function clear() {
    stopJob()
    setBusy(false)
    setPercent(null)
    setDraft('')
    setReviewing(false)
    setApproved(false)
    setError('')
    setNotice('')
  }

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!authorized || !file || busy || draft.trim()) return
    stopJob()
    const stamp = generation.current
    setBusy(true)
    setPercent(null)
    setApproved(false)
    setError('')
    setNotice('')

    function fail(message: string) {
      if (stamp !== generation.current) return
      stopJob()
      setBusy(false)
      setError(message)
    }

    try {
      const buffer = await checkedImage(file)
      if (stamp !== generation.current) return
      const worker = new Worker('/ocr/read-image.js', { name: '本机文字识别' })
      const timeout = setTimeout(
        () => fail('本次识别超时。请裁小截图，或直接粘贴所需文字。'),
        120_000,
      )
      activeJob.current = { worker, timeout }
      worker.onerror = (event) => {
        event.preventDefault()
        fail(OCR_FAILURE)
      }
      worker.onmessageerror = () => fail(OCR_FAILURE)
      worker.onmessage = (event: MessageEvent<Result>) => {
        if (stamp !== generation.current) return
        const result = event.data
        if (result.kind === 'progress') {
          setPercent(result.percent)
        } else if (result.kind === 'done') {
          const text = redactedText(result.text)
          stopJob()
          setBusy(false)
          setDraft(text)
          if (text) {
            setNotice('文字已提取。请对照原内容纠正错字，删除昵称和无关细节。')
            requestAnimationFrame(() => editor.current?.focus())
          } else {
            setError('没有读到可用文字。请裁出清晰的文字区域，或改用手动输入。')
          }
        } else {
          fail(OCR_FAILURE)
        }
      }
      worker.postMessage({ buffer, language }, [buffer])
    } catch (cause) {
      fail(cause instanceof Error && !(cause instanceof DOMException) ? cause.message : OCR_FAILURE)
    }
  }

  function preview() {
    if (!authorized || busy) return
    const raw = draft.trim()
    if (!raw || raw.length > MAX_CONTEXT_LENGTH) {
      setError(`请保留 1 至 ${MAX_CONTEXT_LENGTH} 字与本次讨论有关的内容。`)
      editor.current?.focus()
      return
    }
    const text = redactedText(raw)
    setError('')
    setNotice('')
    setDraft(text)
    setApproved(false)
    setReviewing(true)
  }

  function useReviewed() {
    if (!authorized || !reviewing || !approved || !draft.trim()) return
    onUse(draft)
    clear()
    setAuthorized(false)
    setNotice('审核后的文字已填入情境。')
  }

  return (
    <section className="safe-import" aria-label="授权素材导入">
      <p className="field-hint">
        截取需要讨论的几句话，先裁掉头像、昵称和定位。图片只在当前浏览器识别。
      </p>
      <label className="check-line">
        <input
          type="checkbox"
          checked={authorized}
          onChange={(event) => {
            clear()
            setAuthorized(event.currentTarget.checked)
          }}
        />
        <span>我有权使用这份素材，涉及他人时已获得对方同意。</span>
      </label>
      {authorized && (
        <>
          {!reviewing && (
            <>
              <label className="field" htmlFor={`${id}-lang`}>
                截图主要语言
                <select
                  id={`${id}-lang`}
                  value={language}
                  disabled={busy || Boolean(draft.trim())}
                  onChange={(event) => setLanguage(event.currentTarget.value)}
                >
                  <option value="chi_sim">简体中文</option>
                  <option value="eng">English</option>
                </select>
              </label>
              <label className="field" htmlFor={`${id}-file`}>
                选择截图
                <input
                  id={`${id}-file`}
                  type="file"
                  accept="image/png,image/jpeg"
                  disabled={busy || Boolean(draft.trim())}
                  onChange={selectFile}
                  aria-describedby={`${id}-format`}
                />
              </label>
              <p id={`${id}-format`} className="field-hint">
                {draft.trim()
                  ? '清空草稿后可更换截图。'
                  : 'PNG 或 JPEG，单张最多 8 MB。也可以直接填写下面的文字。'}
              </p>
              {busy && (
                <div className="ocr-progress">
                  <span role="status">
                    {percent === null ? '正在准备本机识别…' : '正在读取截图文字…'}
                  </span>
                  <progress max="100" value={percent ?? undefined} aria-label="文字识别进度" />
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      clear()
                      setNotice('已取消识别。')
                    }}
                  >
                    取消识别
                  </button>
                </div>
              )}
            </>
          )}
          {reviewing && (
            <h3 ref={reviewTitle} tabIndex={-1}>
              核对将要使用的文字
            </h3>
          )}
          <label className="field" htmlFor={`${id}-text`}>
            {reviewing ? '脱敏预览' : '粘贴或校对素材文字'}
            <textarea
              ref={editor}
              id={`${id}-text`}
              rows={5}
              value={draft}
              disabled={busy}
              readOnly={reviewing}
              autoComplete="off"
              spellCheck={false}
              placeholder="例如：对方在动态里写到，最近在练习手冲咖啡。"
              aria-describedby={`${id}-details`}
              onChange={(event) => {
                setDraft(event.currentTarget.value)
                setError('')
                setNotice('')
              }}
            />
          </label>
          <p className="field-hint" id={`${id}-details`}>
            {reviewing
              ? '请再检查真实姓名、昵称、单位、精确地址和识别有误的号码。'
              : `预览会遮盖常见电话、邮箱、帐号和链接。当前 ${draft.length} / ${MAX_CONTEXT_LENGTH} 字。`}
          </p>
          {reviewing && (
            <label className="check-line">
              <input
                type="checkbox"
                checked={approved}
                onChange={(event) => setApproved(event.currentTarget.checked)}
              />
              <span>我已检查并移除可识别个人的信息。</span>
            </label>
          )}
          <div className="form-actions">
            {reviewing ? (
              <>
                <button type="button" className="button" disabled={!approved} onClick={useReviewed}>
                  使用审核后的文字
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setReviewing(false)
                    setApproved(false)
                    requestAnimationFrame(() => editor.current?.focus())
                  }}
                >
                  继续修改
                </button>
              </>
            ) : (
              <button
                type="button"
                className="button"
                disabled={busy || !draft.trim()}
                onClick={preview}
              >
                预览脱敏文本
              </button>
            )}
            {draft && (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  clear()
                  setNotice('草稿已清空。')
                }}
              >
                清空草稿
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="field-hint" role="status">
          {notice}
        </p>
      )}
    </section>
  )
}
