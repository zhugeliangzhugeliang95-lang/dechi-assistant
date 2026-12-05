import { Component, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Aperture,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Compass,
  ScanText,
  LockKeyhole,
  Menu,
  MessagesSquare,
  NotebookPen,
  PanelLeft,
  Settings2,
  UserRound,
  WifiOff,
  X,
} from 'lucide-react'
import type { ChatSeed, Status } from '../shared/domain'
import { api, message, progressKey, WorkspaceContext } from './ui'
import { NewPeople, Courses, Platform, LessonPage, Missing } from './Catalog'
import Coach from './Coach'
import Learning from './Learning'
import ProfileStudio from './ProfileStudio'
import Analyze from './Analyze'
import { clearExpiredProfile, profileStorageKey, releaseDraft } from './ownProfile'
import { Dates, Settings } from './Records'
import type { InstallPrompt } from './Records'
import './styles.css'
import './studio.css'

const nav = [
  { to: '', label: '形象工作室', short: '形象', icon: Aperture },
  { to: 'analyze', label: '资料分析', short: '分析', icon: ScanText },
  { to: 'coach', label: '聊天军师', short: '聊天', icon: MessagesSquare },
  { to: 'dates', label: '约会手记', short: '手记', icon: NotebookPen },
  { to: 'new', label: '平台指南', short: '指南', icon: Compass },
  { to: 'learn', label: '新手路线', short: '新手', icon: UserRound },
  { to: 'courses', label: '练习课程', short: '课程', icon: BookOpen },
]
function Mark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <i />
      <b />
    </span>
  )
}
function Brand() {
  return (
    <a href="#/" className="brand" aria-label="得吃助手工作台">
      <Mark />
      <span>
        <strong>得吃助手</strong>
        <small>DECHI STUDIO</small>
      </span>
    </a>
  )
}
function currentPath() {
  return window.location.hash.replace(/^#\/?/, '').replace(/\/$/, '')
}
function App() {
  const [path, setPath] = useState(currentPath),
    [status, setStatus] = useState<Status | null>(null),
    [offline, setOffline] = useState(!navigator.onLine),
    [problem, setProblem] = useState(''),
    [drawer, setDrawer] = useState(false),
    [epoch, setEpoch] = useState(0)
  const [resetNotice, setResetNotice] = useState(false)
  const [seed, setSeed] = useState<ChatSeed | null>(null)
  const pendingSeed = useRef<{ path: string; value: ChatSeed } | null>(null)
  const main = useRef<HTMLElement>(null),
    sequence = useRef(0),
    opened = useRef<HTMLButtonElement>(null),
    drawerRef = useRef<HTMLDialogElement>(null)
  const refresh = useCallback(async () => {
    const stamp = ++sequence.current
    try {
      const s = await api<Status>('status')
      if (sequence.current === stamp) {
        if (!s.adult) {
          releaseDraft()
          pendingSeed.current = null
          setSeed(null)
        }
        setStatus(s)
        setProblem('')
        setOffline(false)
      }
    } catch (e) {
      if (sequence.current === stamp) {
        setStatus(null)
        setOffline(!navigator.onLine)
        setProblem(message(e))
      }
    }
  }, [])
  useEffect(() => {
    void refresh()
    clearExpiredProfile()
    const hash = () => {
      setResetNotice(false)
      const next = currentPath()
      setSeed(pendingSeed.current?.path === next ? pendingSeed.current.value : null)
      pendingSeed.current = null
      setPath(next)
      setDrawer(false)
      window.scrollTo({ top: 0, behavior: 'instant' })
      requestAnimationFrame(() => main.current?.focus({ preventScroll: true }))
    }
    const down = () => setOffline(true),
      expired = () => {
        void refresh()
      }
    const cleared = (e: StorageEvent) => {
      if (e.key === 'dechi.reset') {
        releaseDraft()
        pendingSeed.current = null
        setSeed(null)
        setEpoch((x) => x + 1)
        void refresh()
      }
    }
    window.addEventListener('hashchange', hash)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', down)
    window.addEventListener('dechi-session-expired', expired)
    window.addEventListener('storage', cleared)
    return () => {
      window.removeEventListener('hashchange', hash)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', down)
      window.removeEventListener('dechi-session-expired', expired)
      window.removeEventListener('storage', cleared)
    }
  }, [refresh])
  useEffect(() => {
    const el = drawerRef.current
    if (drawer && !el?.open) el?.showModal()
    else if (!drawer && el?.open) el.close()
  }, [drawer])
  const [page = '', sub = '', third = ''] = path.split('/')
  const active =
    page === 'profile' ? '' : page === 'platform' ? 'new' : page === 'lesson' ? 'courses' : page
  const title =
    nav.find((n) => n.to === active)?.label ?? (page === 'settings' ? '隐私与设置' : '工作台')
  useEffect(() => {
    document.title = title + ' · 得吃助手'
  }, [title])
  const accept = async () => {
    sequence.current++
    const s = await api<Status>('session', 'POST', { adult: true })
    setStatus(s)
    setOffline(false)
    setProblem('')
  }
  const forget = () => {
    setResetNotice(true)
    releaseDraft()
    pendingSeed.current = null
    setSeed(null)
    sequence.current++
    try {
      localStorage.removeItem(progressKey)
      localStorage.removeItem(profileStorageKey)
      localStorage.setItem('dechi.reset', String(Date.now()))
    } catch {}
    setStatus((s) => (s ? { ...s, adult: false } : s))
    setEpoch((n) => n + 1)
    void refresh()
  }
  const renderLink = (item: (typeof nav)[number], compact = false) => (
    <a
      key={item.to}
      className={'nav-link ' + (active === item.to ? 'current' : '')}
      aria-current={active === item.to ? 'page' : undefined}
      href={'#/' + item.to}
      onClick={() => setDrawer(false)}
    >
      <item.icon size={compact ? 20 : 18} />
      <span>{compact ? item.short : item.label}</span>
    </a>
  )
  const mode = offline
    ? '离线阅读'
    : status?.mode === 'live'
      ? /^localhost:|^127\.0\.0\.1:/.test(status.provider ?? '')
        ? '本机模型'
        : '模型辅助'
      : status?.mode === 'demo'
        ? '演示模式'
        : status?.mode === 'unavailable'
          ? '配置待完善'
          : problem
            ? '服务未连接'
            : '连接中'
  const date = new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(new Date())
  const routes: Record<string, ReactNode> = {
    '': <ProfileStudio />,
    new: <NewPeople />,
    learn: <Learning id={sub} />,
    platform: <Platform id={sub} />,
    coach: <Coach start={sub} platform={third} seed={seed} />,
    analyze: (
      <Analyze
        start={sub}
        onChat={(v) => {
          const destination =
            'coach/' + (sub === 'new' ? 'new' : 'contact') + (third ? '/' + third : '')
          pendingSeed.current = { path: destination, value: v }
          window.location.hash = '/' + destination
        }}
      />
    ),
    profile: (
      <ProfileStudio
        first={
          sub === 'bio'
            ? 1
            : sub === 'style'
              ? 2
              : sub === 'moments'
                ? 3
                : sub === 'preview'
                  ? 4
                  : 0
        }
      />
    ),
    dates: <Dates />,
    courses: <Courses />,
    lesson: <LessonPage id={sub} />,
    settings: <Settings />,
  }
  return (
    <WorkspaceContext.Provider value={{ status, offline, problem, accept, refresh, forget }}>
      <div className="app-shell">
        <a
          href="#main-content"
          className="skip"
          onClick={(e) => {
            e.preventDefault()
            main.current?.focus()
          }}
        >
          跳到主要内容
        </a>
        <aside className="sidebar">
          <Brand />
          <div className="rail-body">
            <span className="rail-label">工作空间</span>
            <nav aria-label="工作空间">{nav.slice(0, 4).map((n) => renderLink(n))}</nav>
            <span className="rail-label">学习与探索</span>
            <nav aria-label="学习与探索">{nav.slice(4).map((n) => renderLink(n))}</nav>
          </div>
          <div className="rail-foot">
            <a className={'nav-link ' + (page === 'settings' ? 'current' : '')} href="#/settings">
              <Settings2 size={18} />
              隐私与设置
            </a>
            <div className="age">
              <LockKeyhole size={13} />
              18+ 成年人工作区
            </div>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="crumb">
              <PanelLeft size={17} />
              <span>我的空间</span>
              <ChevronRight size={13} />
              <strong>{title}</strong>
            </div>
            <div className="mobile-brand">
              <button
                className="icon-btn"
                ref={opened}
                onClick={() => setDrawer(true)}
                aria-label="打开导航菜单"
              >
                <Menu size={21} />
              </button>
              <Brand />
            </div>
            <div className="top-right">
              <span className="today">
                <CalendarDays size={14} />
                {date}
              </span>
              <a className="mode" href="#/settings">
                <i />
                {mode}
              </a>
              <a className="account" href="#/settings" aria-label="个人设置">
                <UserRound size={17} />
              </a>
            </div>
          </header>
          <main
            ref={main}
            id="main-content"
            tabIndex={-1}
            className={'main-content ' + (page === '' ? 'home' : '')}
          >
            <div className="page-in" key={path + '-' + epoch}>
              {offline && (
                <p className="offline" role="status">
                  <WifiOff size={16} />
                  离线阅读中，联网后可使用私人工作区。
                </p>
              )}
              {resetNotice && page === 'settings' && (
                <p className="feedback" role="status">
                  已清除这个工作区的数据及本机课程进度。
                </p>
              )}
              {routes[page] ?? <Missing />}
            </div>
          </main>
        </div>
        <nav className="bottom-nav" aria-label="手机主导航">
          {nav.filter((n) => n.to !== 'new' && n.to !== 'learn').map((n) => renderLink(n, true))}
        </nav>
        <dialog
          className="mobile-dialog"
          ref={drawerRef}
          onCancel={() => setDrawer(false)}
          onClose={() => {
            setDrawer(false)
            opened.current?.focus()
          }}
          aria-label="导航菜单"
        >
          <div className="panel-title">
            <Brand />
            <button className="icon-btn" aria-label="关闭导航菜单" onClick={() => setDrawer(false)}>
              <X size={22} />
            </button>
          </div>
          <nav aria-label="全部导航">
            {nav.map((n) => renderLink(n))}
            <a className="nav-link" href="#/settings" onClick={() => setDrawer(false)}>
              <Settings2 size={18} />
              隐私与设置
            </a>
          </nav>
        </dialog>
      </div>
    </WorkspaceContext.Provider>
  )
}
class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="paper gate">
        <h1>页面未能正常打开</h1>
        <p>可以重新载入，回到工作台。</p>
        <button
          className="button"
          onClick={() => {
            location.hash = '/'
            location.reload()
          }}
        >
          重新打开
        </button>
      </main>
    ) : (
      this.props.children
    )
  }
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  window.dechiInstall = e as InstallPrompt
  window.dispatchEvent(new Event('dechi-install'))
})
window.addEventListener('appinstalled', () => {
  window.dechiInstall = undefined
  window.dispatchEvent(new Event('dechi-install'))
})
createRoot(document.getElementById('root')!).render(
  <AppBoundary>
    <App />
  </AppBoundary>,
)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
