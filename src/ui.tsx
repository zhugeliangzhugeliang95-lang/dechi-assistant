import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  LockKeyhole,
  CircleAlert,
  RefreshCw,
} from 'lucide-react'
import type { Status } from '../shared/domain'

export interface Workspace {
  status: Status | null
  offline: boolean
  problem: string
  accept: () => Promise<void>
  refresh: () => Promise<void>
  forget: () => void
}
export const WorkspaceContext = createContext<Workspace>(null!)
export const useWorkspace = () => useContext(WorkspaceContext)
export async function api<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  if (signal?.aborted) cancel()
  else signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(
    cancel,
    path === 'coach' || path === 'learning/free/turn' ? 160_000 : 30_000,
  )
  try {
    let res: Response
    try {
      res = await fetch('/api/' + path, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          ...(method === 'GET' ? {} : { 'X-Dechi-Action': 'reviewed' }),
          ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: data === undefined ? undefined : JSON.stringify(data),
      })
    } catch (e) {
      if (signal?.aborted) throw e
      throw Error('连接未完成。请检查网络或本机服务，再重试。')
    }
    const result = await res.json().catch(() => null)
    if (!res.ok || !result) {
      if (res.status === 401) window.dispatchEvent(new Event('dechi-session-expired'))
      throw Error(result?.error || '服务暂时不可用，请稍后重试。')
    }
    return result
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
export const message = (e: unknown) => (e instanceof Error ? e.message : '操作未完成，请重试。')
export function Feedback({ error, ok }: { error?: string; ok?: string }) {
  if (error)
    return (
      <p className="feedback err" role="alert">
        <CircleAlert size={16} />
        {error}
      </p>
    )
  if (ok)
    return (
      <p className="feedback" role="status">
        <ShieldCheck size={16} />
        {ok}
      </p>
    )
  return null
}
export function PageTitle({
  title,
  desc,
  back,
  children,
}: {
  title: string
  desc?: string
  back?: { to: string; label: string }
  children?: ReactNode
}) {
  return (
    <header className="page-title">
      {back && (
        <a className="back" href={'#/' + back.to}>
          <ArrowLeft size={15} />
          {back.label}
        </a>
      )}
      <h1>{title}</h1>
      {desc && <p>{desc}</p>}
      {children}
    </header>
  )
}
export function SectionHead({
  title,
  href,
  link,
}: {
  title: string
  href?: string
  link?: string
}) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {href && (
        <a className="text-link" href={'#/' + href}>
          {link ?? '查看全部'}
          <ArrowRight size={15} />
        </a>
      )}
    </div>
  )
}
export function Gate({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  const { status, accept, refresh, problem, offline } = useWorkspace()
  const [agreed, setAgreed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  if (status?.adult) return <>{children}</>
  if (!status || offline)
    return (
      <div className="paper gate">
        <LockKeyhole aria-hidden="true" />
        <h2>{offline || problem ? '工作区暂时未连接' : '正在读取工作区…'}</h2>
        {(offline || problem) && (
          <>
            <p>{problem || '联网后可继续使用私人工作区。平台指南和课程仍可阅读。'}</p>
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                void refresh()
              }}
            >
              <RefreshCw size={16} />
              重新连接
            </button>
          </>
        )}
      </div>
    )
  return (
    <div className={compact ? 'studio-access-bar' : 'paper gate'}>
      <span className="tool-icon sage">
        <ShieldCheck />
      </span>
      {!compact && (
        <>
          <h2>进入成年人的私人工作区</h2>
          <p>只处理你有权使用的内容。对方分享的文字或截图，需要先征得对方同意。</p>
        </>
      )}
      <label className="check-line">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        我已满 18 周岁，交流对象也已成年。
      </label>
      <button
        className="button"
        disabled={!agreed || busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          try {
            await accept()
          } catch (e) {
            setError(message(e))
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? '正在进入…' : '进入工作区'}
        <ArrowRight size={16} />
      </button>
      <Feedback error={error} />
    </div>
  )
}
export async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value)
    return
  }
  const field = document.createElement('textarea')
  field.value = value
  field.style.position = 'fixed'
  field.style.opacity = '0'
  document.body.append(field)
  const previous = document.activeElement as HTMLElement | null
  try {
    field.select()
    if (!document.execCommand('copy')) throw Error('请长按文字或选中后手动复制。')
  } finally {
    field.remove()
    previous?.focus()
  }
}
export const progressKey = 'dechi.learning.v1'
export function readProgress(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(progressKey) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
