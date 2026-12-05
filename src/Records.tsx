import { calendarEvent } from './calendar'
import { downloadFile } from './profileExport'
import { clearDeviceProfile } from './ownProfile'
import { useCallback, useEffect, useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  Database,
  Download,
  MapPin,
  NotebookPen,
  Plus,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react'
import type { DateNote, MemoryItem } from '../shared/domain'
import { api, Feedback, Gate, message, PageTitle, progressKey, useWorkspace } from './ui'

export function useRecords<T>(path: string) {
  const [rows, setRows] = useState<T[]>([]),
    [loading, setLoading] = useState(true),
    [loadError, setError] = useState(''),
    [revision, setRevision] = useState(0)
  useEffect(() => {
    const c = new AbortController()
    setLoading(true)
    setError('')
    api<T[]>(path, 'GET', undefined, c.signal)
      .then((v) => {
        if (!c.signal.aborted) setRows(v)
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e))
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false)
      })
    return () => c.abort()
  }, [path, revision])
  const refresh = useCallback(() => setRevision((n) => n + 1), [])
  return { rows, loading, loadError, refresh }
}
export function ConfirmRemove({
  label,
  onConfirm,
}: {
  label: string
  onConfirm: () => Promise<void>
}) {
  const [ask, setAsk] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return (
    <div className="delete-action">
      {ask ? (
        <>
          <span>确定{label}？</span>
          <button
            className="mini danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
                setAsk(false)
              } catch (e) {
                setError(message(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            确认{label}
          </button>
          <button
            className="mini"
            disabled={busy}
            onClick={() => {
              setAsk(false)
              setError('')
            }}
          >
            取消
          </button>
        </>
      ) : (
        <button className="mini" onClick={() => setAsk(true)}>
          <Trash2 size={14} />
          {label}
        </button>
      )}
      <Feedback error={error} />
    </div>
  )
}
function RecordLoad({ error, retry }: { error: string; retry: () => void }) {
  return error ? (
    <div>
      <Feedback error={error} />
      <button className="text-link" onClick={retry}>
        重新读取
      </button>
    </div>
  ) : null
}
function DateEntry({ row, reload }: { row: DateNote; reload: () => void }) {
  const [editingPlan, setEditingPlan] = useState(false)
  const [editing, setEditing] = useState(false),
    [review, setReview] = useState(row.review),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState('')
  return (
    <article className="entry">
      <div className="panel-title">
        <h3>{row.title}</h3>
        <ConfirmRemove
          label="删除"
          onConfirm={async () => {
            await api('dates/' + row.id, 'DELETE')
            reload()
          }}
        />
      </div>
      <p className="entry-meta">
        <span>
          <CalendarDays size={14} />
          {new Intl.DateTimeFormat('zh-CN', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(new Date(row.moment))}
        </span>
        <span>
          <MapPin size={14} />
          {row.place}
        </span>
      </p>
      <div className="minor-actions">
        <button disabled={editing || editingPlan} onClick={() => setEditingPlan(true)}>
          修改时间地点
        </button>
        <button
          onClick={() =>
            downloadFile(
              new Blob([calendarEvent(row)], { type: 'text/calendar;charset=utf-8' }),
              '约会安排.ics',
            )
          }
        >
          <Download size={15} />
          导出到日历
        </button>
      </div>
      {editingPlan && (
        <ScheduleForm
          row={row}
          onCancel={() => setEditingPlan(false)}
          onSaved={() => {
            setEditingPlan(false)
            reload()
          }}
        />
      )}
      {editing ? (
        <div className="review-box">
          <label className="field">
            我的复盘
            <textarea
              rows={3}
              maxLength={800}
              value={review}
              onChange={(e) => setReview(e.target.value)}
              placeholder="发生的一件事、我当时的感受、下次想怎样。"
            />
          </label>
          <div className="form-actions">
            <button
              className="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  await api('dates/' + row.id, 'PATCH', {
                    review,
                    consent: true,
                    expectedUpdated: row.updated,
                  })
                  setEditing(false)
                  setNotice('复盘已保存。')
                  reload()
                } catch (e) {
                  setError(message(e))
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Save size={15} />
              保存我的复盘
            </button>
            <button className="button secondary" disabled={busy} onClick={() => setEditing(false)}>
              取消
            </button>
          </div>
        </div>
      ) : (
        <>
          {row.review && <p className="review-content">{row.review}</p>}
          <button
            className="text-link"
            disabled={editingPlan}
            onClick={() => {
              setReview(row.review)
              setEditing(true)
              setNotice('')
            }}
          >
            <NotebookPen size={15} />
            {row.review ? '编辑复盘' : '写一段复盘'}
          </button>
        </>
      )}
      <Feedback error={error} ok={notice} />
      {error && (
        <button className="text-link" onClick={reload}>
          重新读取手记
        </button>
      )}
    </article>
  )
}
function localTimeInput(iso: string) {
  const d = new Date(iso)
  return new Date(d.valueOf() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
function ScheduleForm({
  row,
  onSaved,
  onCancel,
}: {
  row?: DateNote
  onSaved: () => void
  onCancel?: () => void
}) {
  const [title, setTitle] = useState(row?.title || ''),
    [time, setTime] = useState(row ? localTimeInput(row.moment) : ''),
    [place, setPlace] = useState(row?.place || ''),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [ok, setOk] = useState('')
  return (
    <form
      className={row ? 'review-box' : 'paper'}
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError('')
        setOk('')
        try {
          if (!Number.isFinite(new Date(time).valueOf())) throw Error('请选择有效的日期与时间。')
          await api(row ? 'dates/' + row.id : 'dates', row ? 'PATCH' : 'POST', {
            expectedUpdated: row?.updated,
            title,
            place,
            moment: new Date(time).toISOString(),
            consent,
          })
          setTitle('')
          setTime('')
          setPlace('')
          setConsent(false)
          setOk('安排已保存。')
          onSaved()
        } catch (e) {
          setError(message(e))
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>
        <CalendarDays size={20} />
        {row ? '调整已约好的安排' : '记下一次安排'}
      </h2>
      <fieldset disabled={busy}>
        <legend className="sr-only">约会安排</legend>
        <label className="field">
          活动
          <input
            required
            maxLength={60}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setConsent(false)
            }}
            placeholder="例如，一起逛摄影展"
          />
        </label>
        <label className="field">
          当地日期与时间
          <input
            type="datetime-local"
            required
            value={time}
            onChange={(e) => {
              setTime(e.target.value)
              setConsent(false)
            }}
          />
        </label>
        <label className="field">
          公共地点
          <input
            required
            maxLength={80}
            value={place}
            onChange={(e) => {
              setPlace(e.target.value)
              setConsent(false)
            }}
            placeholder="例如，市美术馆入口"
          />
        </label>
        <label className="check-line">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          {row ? '双方已确认这次变动，我愿意保存。' : '我愿意把这份安排保存在本工作区。'}
        </label>
        <button
          className="button"
          disabled={!consent || !title.trim() || !time || !place.trim() || busy}
        >
          <Plus size={17} />
          {row ? '保存变动' : '保存安排'}
        </button>
      </fieldset>
      {onCancel && (
        <button type="button" className="text-link" disabled={busy} onClick={onCancel}>
          取消修改
        </button>
      )}
      <Feedback error={error} ok={ok} />
      {error && row && (
        <button type="button" className="text-link" onClick={onSaved}>
          放弃修改并重新读取
        </button>
      )}
    </form>
  )
}
function DatesWork() {
  const { rows, loading, loadError, refresh } = useRecords<DateNote>('dates')
  return (
    <div className="record-grid">
      <ScheduleForm onSaved={refresh} />
      <section className="paper">
        <h2>
          <NotebookPen size={20} />
          安排与复盘
        </h2>
        <RecordLoad error={loadError} retry={refresh} />
        {loading ? (
          <p role="status" className="muted">
            正在读取手记…
          </p>
        ) : !loadError && !rows.length ? (
          <div className="empty">
            <CalendarDays size={28} />
            <h3>还没有约会安排</h3>
            <p>和对方商量好之后，在这里记下活动、时间和公共地点。</p>
          </div>
        ) : (
          rows.map((row) => <DateEntry key={row.id} row={row} reload={refresh} />)
        )}
      </section>
    </div>
  )
}
export function Dates() {
  return (
    <>
      <PageTitle title="约会手记" desc="只记录双方确认的安排，见面后写下自己的感受。" />
      <Gate>
        <DatesWork />
      </Gate>
    </>
  )
}
function Memories() {
  const { rows, loading, loadError, refresh } = useRecords<MemoryItem>('memories')
  const [body, setBody] = useState(''),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [ok, setOk] = useState('')
  return (
    <section className="paper" id="memories">
      <h2>
        <Database size={19} />
        上下文记忆
      </h2>
      <p className="muted">
        只写下一次交流还需要的背景。每次聊天由你选择是否引用，单条最多保留 30 天。
      </p>
      <label className="field">
        必要背景
        <input
          maxLength={180}
          value={body}
          placeholder="例如，我希望邀约时先商量可选的时间。"
          onChange={(e) => {
            setBody(e.target.value)
            setConsent(false)
            setOk('')
          }}
        />
      </label>
      <label className="check-line">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        我有权保存这条已脱敏的背景，并同意留存。
      </label>
      <button
        className="button secondary"
        disabled={!body.trim() || !consent || busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          setOk('')
          try {
            await api('memories', 'POST', { body, consent })
            setBody('')
            setConsent(false)
            setOk('这条背景已保存。')
            refresh()
          } catch (e) {
            setError(message(e))
          } finally {
            setBusy(false)
          }
        }}
      >
        <Plus size={16} />
        保存这条记忆
      </button>
      <Feedback error={error} ok={ok} />
      <div className="saved-list">
        <h3>已保存的背景</h3>
        <RecordLoad error={loadError} retry={refresh} />
        {loading ? (
          <p className="muted" role="status">
            正在读取…
          </p>
        ) : !loadError && !rows.length ? (
          <p className="muted">当前没有已保存的背景。</p>
        ) : (
          rows.map((m) => (
            <div className="memory-row" key={m.id}>
              <div>
                <p>{m.body}</p>
                <small>
                  {m.kind === 'quote' ? '已存话题 · ' : ''}
                  {new Date(m.expires).toLocaleDateString('zh-CN')} 到期
                </small>
              </div>
              <ConfirmRemove
                label="删除"
                onConfirm={async () => {
                  await api('memories/' + m.id, 'DELETE')
                  setOk('记忆已删除。')
                  refresh()
                }}
              />
            </div>
          ))
        )}
      </div>
    </section>
  )
}
function Cleanup() {
  const { forget } = useWorkspace()
  return (
    <section className="paper">
      <h2>
        <Trash2 size={19} />
        清除我的工作区
      </h2>
      <p className="muted">
        清除这台浏览器保存的个人主页、照片副本、朋友圈草稿、记忆、约会手记、新手练习进度、自由陪练的原文与摘要、课程进度和成年确认。删除后无法恢复。
      </p>
      <ConfirmRemove
        label="清除全部数据"
        onConfirm={async () => {
          await clearDeviceProfile()
          await api('workspace', 'DELETE')
          forget()
        }}
      />
    </section>
  )
}
export function Settings() {
  const { status, offline } = useWorkspace()
  const [progressNotice, setProgressNotice] = useState(''),
    [toInstall, setToInstall] = useState<InstallPrompt | null>(null)
  useEffect(() => {
    const sync = () => setToInstall(window.dechiInstall ?? null)
    sync()
    window.addEventListener('dechi-install', sync)
    return () => window.removeEventListener('dechi-install', sync)
  }, [])
  return (
    <>
      <PageTitle
        title="隐私与设置"
        desc="查看当前服务、管理获准保存的背景，也可以随时清除工作区。"
      />
      <div className="settings-stack">
        <section className="paper">
          <h2>
            <ShieldCheck size={19} />
            数据如何使用
          </h2>
          <dl className="settings-dl">
            <div>
              <dt>建议来源</dt>
              <dd>
                {offline
                  ? '离线'
                  : status?.mode === 'live'
                    ? status.model + ' · ' + status.provider
                    : status?.mode === 'demo'
                      ? '规则演示 · 未连接模型'
                      : status?.mode === 'unavailable'
                        ? '模型配置不完整'
                        : '正在连接'}
              </dd>
            </div>
            <div>
              <dt>截图与自己的照片</dt>
              <dd>本机裁切。选择保存时，压缩副本留在此浏览器。仅在单独同意后才会打开外部修图。</dd>
            </div>
            <div>
              <dt>对话原文与回复</dt>
              <dd>离开页面即清除草稿。单独授权的原句保存在「已存话题」。</dd>
            </div>
            <div>
              <dt>AI 自由陪练</dt>
              <dd>主动开始后，最近四轮、所选细节与摘要最多暂存 24 小时。可在陪练页提前清除。</dd>
            </div>
            <div>
              <dt>保存周期</dt>
              <dd>本浏览器工作区从成年确认起有效 30 天</dd>
            </div>
          </dl>
          <a
            className="source"
            href="/third-party-notices.txt"
            target="_blank"
            rel="noopener noreferrer"
          >
            第三方软件声明
          </a>
        </section>
        <Gate>
          <Memories />
          <Cleanup />
        </Gate>
        <section className="paper">
          <h2>
            <Smartphone size={19} />
            主屏幕与离线阅读
          </h2>
          <p className="muted">
            iPhone 在 Safari 的分享菜单中选择「添加到主屏幕」。Android
            在支持的浏览器菜单中选择「安装应用」或「添加到主屏幕」。安装功能需要 HTTPS
            或本机地址。首次成功加载后，可以离线阅读指南和课程。
          </p>
          {toInstall && (
            <button
              className="button secondary"
              onClick={async () => {
                await toInstall.prompt()
                await toInstall.userChoice
                window.dechiInstall = undefined
                setToInstall(null)
              }}
            >
              <Download size={16} />
              安装到这台设备
            </button>
          )}
          <button
            className="mini"
            onClick={() => {
              try {
                localStorage.removeItem(progressKey)
                setProgressNotice('本浏览器的课程进度已清除。')
              } catch {
                setProgressNotice('浏览器未允许清除进度。')
              }
            }}
          >
            <BookOpen size={15} />
            清除本机课程进度
          </button>
          <Feedback ok={progressNotice} />
        </section>
      </div>
    </>
  )
}
export interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}
declare global {
  interface Window {
    dechiInstall?: InstallPrompt
  }
}
