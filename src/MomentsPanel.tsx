import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ClipboardCopy,
  Images,
  MessageCircle,
  Plus,
  Trash2,
} from 'lucide-react'
import { momentPhotos } from './ownProfile'
import type { Moment, OwnProfile } from './ownProfile'
import { postKinds } from './studioContent'
import { decodePhoto } from './photoFiles'
import { copyText, Feedback, message } from './ui'
import { MomentGuide } from './StudioGuide'
import { WritingWorkshop } from './WritingWorkshop'

const blank: Moment = { id: '', kind: postKinds[0], body: '', pictures: [] }
function moved<T>(list: T[], from: number, to: number) {
  const next = [...list]
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}

export function MomentsPanel({ p, put }: { p: OwnProfile; put: (v: OwnProfile) => void }) {
  const draft = p.composing || blank
  const [writerVersion, setWriterVersion] = useState(0)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const serial = useRef(0)
  const latest = useRef(p)
  latest.current = p
  const editor = useRef<HTMLDivElement>(null)
  useEffect(
    () => () => {
      serial.current++
    },
    [],
  )
  function change(patch: Partial<Moment>) {
    setNote('')
    setError('')
    put({ ...p, composing: { ...draft, ...patch } })
  }
  function apply() {
    const row = { ...draft, id: draft.id || crypto.randomUUID(), body: draft.body.trim() }
    const moments = draft.id
      ? p.moments.map((m) => (m.id === draft.id ? row : m))
      : [...p.moments, row]
    put({ ...p, moments, composing: undefined })
    setWriterVersion((v) => v + 1)
    setNote('已放入朋友圈编排。')
    setError('')
  }
  async function addFiles(files: File[]) {
    if (!files.length) return
    setReading(true)
    setNote('')
    setError('')
    const request = ++serial.current
    const capacity = 9 - draft.pictures.length
    const added: string[] = []
    const problems: string[] = []
    for (const f of files.slice(0, capacity)) {
      try {
        added.push(await decodePhoto(f))
      } catch (e) {
        problems.push(message(e))
      }
      if (request !== serial.current) return
    }
    const current = latest.current
    const composing = current.composing || blank
    if (added.length)
      put({ ...current, composing: { ...composing, pictures: [...composing.pictures, ...added] } })
    setReading(false)
    setError(problems[0] || '')
    if (files.length > capacity) setNote('每条最多九张，已放入剩余图片位。')
  }

  return (
    <>
      <div className="section-heading">
        <div>
          <h2>把几条朋友圈连起来看</h2>
          <p>用实拍和自己的话编排，第一张图就是这条动态的封面。</p>
        </div>
        <span>{p.moments.length} / 12</span>
      </div>
      <div className="moment-list">
        {p.moments.map((m, i) => {
          const photos = momentPhotos(p, m)
          return (
            <div className="moment-row" key={m.id}>
              {photos.length ? (
                <img alt="" src={photos[0]} />
              ) : (
                <span className="moment-mark">
                  <MessageCircle />
                </span>
              )}
              <div>
                <small>
                  {m.kind}
                  {photos.length ? ' · ' + photos.length + ' 张' : ''}
                </small>
                <p>{m.body || '照片动态'}</p>
                <div className="minor-actions">
                  <button
                    aria-label={'复制动态' + (i + 1) + '配文'}
                    disabled={!m.body}
                    onClick={async () => {
                      try {
                        await copyText(m.body)
                        setNote('这条动态的配文已复制。')
                        setError('')
                      } catch (e) {
                        setError(message(e))
                      }
                    }}
                  >
                    <ClipboardCopy size={14} />
                    复制配文
                  </button>
                  <button
                    aria-label={'编辑动态' + (i + 1)}
                    disabled={reading || !!p.composing}
                    onClick={() => {
                      put({ ...p, composing: { ...m } })
                      setNote('')
                      setError('')
                      requestAnimationFrame(() =>
                        editor.current?.scrollIntoView({ block: 'center' }),
                      )
                    }}
                  >
                    编辑
                  </button>
                  <button
                    aria-label={'上移动动态' + (i + 1)}
                    disabled={i === 0}
                    onClick={() => put({ ...p, moments: moved(p.moments, i, i - 1) })}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    aria-label={'下移动动态' + (i + 1)}
                    disabled={i === p.moments.length - 1}
                    onClick={() => put({ ...p, moments: moved(p.moments, i, i + 1) })}
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    aria-label={'移除动态' + (i + 1)}
                    disabled={reading || draft.id === m.id}
                    onClick={() => put({ ...p, moments: p.moments.filter((x) => x.id !== m.id) })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="post-compose" ref={editor}>
        <h3>{draft.id ? '编辑这条动态' : '新建一条动态'}</h3>
        <label className="field">
          内容类型
          <select value={draft.kind} onChange={(e) => change({ kind: e.target.value })}>
            {postKinds.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <WritingWorkshop
          key={draft.id + '-' + writerVersion}
          mode="moment"
          value={draft.body}
          apply={(body) => change({ body })}
        />
        <label className="field">
          这次发生了什么
          <textarea
            rows={3}
            maxLength={240}
            value={draft.body}
            onChange={(e) => change({ body: e.target.value })}
            placeholder="写一句自己的感受，也可以只发一组图。"
          />
        </label>
        <MomentGuide
          key={JSON.stringify([
            draft.id,
            draft.body,
            draft.pictures.length,
            p.moments.map((m) => [m.id, m.body]),
          ])}
          draft={draft}
          moments={p.moments}
        />
        <label className="button secondary file-button moment-upload">
          <Images size={16} />
          {reading ? '正在准备配图…' : '从相册添加本条配图'}
          <input
            aria-label="从相册添加本条配图"
            type="file"
            multiple
            accept="image/png,image/jpeg"
            disabled={reading || draft.pictures.length >= 9}
            onChange={(e) => {
              const files = Array.from(e.currentTarget.files || [])
              e.currentTarget.value = ''
              void addFiles(files)
            }}
          />
        </label>
        {p.photos.some(Boolean) && (
          <>
            <p className="export-hint">也可以选用主页照片</p>
            <div className="attach-grid">
              {p.photos.map(
                (src, i) =>
                  src && (
                    <button
                      key={i}
                      aria-label={'配图' + (i + 1)}
                      aria-pressed={draft.pictures.includes(i)}
                      disabled={
                        reading || (!draft.pictures.includes(i) && draft.pictures.length >= 9)
                      }
                      onClick={() =>
                        change({
                          pictures: draft.pictures.includes(i)
                            ? draft.pictures.filter((x) => x !== i)
                            : [...draft.pictures, i],
                        })
                      }
                    >
                      <img src={src} alt="" />
                      {draft.pictures.includes(i) && <Check size={16} />}
                    </button>
                  ),
              )}
            </div>
          </>
        )}
        {!!draft.pictures.length && (
          <div className="picture-sequence">
            <h4>本条配图顺序</h4>
            <ol>
              {draft.pictures.map((pic, i) => (
                <li key={i}>
                  <div>
                    <img
                      src={typeof pic === 'number' ? p.photos[pic] : pic}
                      alt={'本条实拍 ' + (i + 1)}
                    />
                    <span>{i === 0 ? '首图' : i + 1}</span>
                  </div>
                  <div className="picture-controls">
                    <button
                      aria-label={'前移配图' + (i + 1)}
                      disabled={reading || i === 0}
                      onClick={() => change({ pictures: moved(draft.pictures, i, i - 1) })}
                    >
                      <ArrowLeft size={15} />
                    </button>
                    <button
                      aria-label={'后移配图' + (i + 1)}
                      disabled={reading || i === draft.pictures.length - 1}
                      onClick={() => change({ pictures: moved(draft.pictures, i, i + 1) })}
                    >
                      <ArrowRight size={15} />
                    </button>
                    <button
                      aria-label={'移除本条实拍' + (i + 1)}
                      disabled={reading}
                      onClick={() => change({ pictures: draft.pictures.filter((_, n) => n !== i) })}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
        {p.composing && (
          <p className="export-hint">切换步骤可继续编辑。要留到下次打开，请点「保存到本机」。</p>
        )}
        <div className="form-actions">
          <button
            className="button"
            disabled={
              reading ||
              (!draft.body.trim() && !draft.pictures.length) ||
              (!draft.id && p.moments.length >= 12)
            }
            onClick={apply}
          >
            <Plus size={16} />
            {draft.id ? '更新这条动态' : '加入朋友圈编排'}
          </button>
          {p.composing && (
            <button
              className="text-link"
              disabled={reading}
              onClick={() => {
                put({ ...p, composing: undefined })
                setWriterVersion((v) => v + 1)
                setError('')
                setNote(draft.id ? '已取消本次修改。' : '已放弃这条草稿。')
              }}
            >
              {draft.id ? '取消编辑' : '放弃这条草稿'}
            </button>
          )}
        </div>
        <Feedback error={error} ok={note} />
      </div>
    </>
  )
}
