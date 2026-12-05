import { useState } from 'react'
import {
  Aperture,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Compass,
  ExternalLink,
  Feather,
  MessagesSquare,
  NotebookPen,
  Sparkles,
} from 'lucide-react'
import { platforms, lessons } from './content'
import type { Lesson } from './content'
import { Feedback, PageTitle, progressKey, readProgress } from './ui'

function CourseArtwork({ art }: { art: string }) {
  const Icon = art === 'profile' ? Aperture : art === 'talk' ? MessagesSquare : NotebookPen
  return (
    <div className={'exercise-art exercise-' + art} aria-hidden="true">
      <i />
      <Icon />
      <b />
    </div>
  )
}
export function CourseTiles({ items }: { items: Lesson[] }) {
  return (
    <div className="course-grid">
      {items.map((l) => (
        <a key={l.id} className="course-tile" href={'#/lesson/' + l.id}>
          <div className={'course-img art-' + l.art}>
            <CourseArtwork art={l.art} />
            <span className="image-arrow">
              <ArrowUpRight size={17} />
            </span>
          </div>
          <div className="course-caption">
            <span className="course-meta">
              {l.category}
              <i /> <Clock3 size={12} />
              {l.minutes} 分钟
            </span>
            <h3>{l.title}</h3>
          </div>
        </a>
      ))}
    </div>
  )
}
export function NewPeople() {
  return (
    <>
      <PageTitle title="认识新人" desc="从你使用的平台开始，找一个有话可聊的具体细节。" />
      <a className="text-link coach-bridge" href="#/profile/preview">
        回看我准备的主页 <ArrowRight size={14} />
      </a>
      <div className="guide-list">
        {platforms.map((p) => (
          <a className="row-link platform-row" href={'#/platform/' + p.id} key={p.id}>
            <span className={'platform-mark p-' + p.id}>{p.mark}</span>
            <span>
              <strong>{p.name}</strong>
              <small>{p.tagline}</small>
            </span>
            <ChevronRight size={18} />
          </a>
        ))}
      </div>
      <a className="side-cta" href="#/coach/new">
        <Compass size={20} />
        直接练习开场
        <ArrowRight size={16} />
      </a>
    </>
  )
}
export function Platform({ id }: { id: string }) {
  const p = platforms.find((x) => x.id === id)
  if (!p) return <Missing />
  return (
    <article className="reading">
      <PageTitle back={{ to: 'new', label: '平台指南' }} title={p.name + '指南'} desc={p.tagline} />
      <div className="paper">
        <p className="lead">{p.intro}</p>
        <ol className="steps">
          {p.steps.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <div className="quote">
          <Feather size={19} />
          <div>
            <h3>开场示例</h3>
            <p>{p.example}</p>
          </div>
        </div>
        <p className="muted">{p.boundary}</p>
        <a className="button" href={'#/analyze/new/' + id}>
          分析资料，准备开场
          <ArrowRight size={16} />
        </a>
      </div>
      <a href={p.source} className="source" target="_blank" rel="noopener noreferrer">
        平台公开介绍
        <ExternalLink size={13} />
      </a>
    </article>
  )
}
export function Courses() {
  const [category, setCategory] = useState('全部')
  const tabs = ['全部', ...new Set(lessons.map((l) => l.category))]
  return (
    <>
      <PageTitle title="练习课程" desc="挑一节读完，用一个小练习带进自己的生活。" />
      <div className="choices filters" aria-label="课程筛选">
        {tabs.map((x) => (
          <button
            key={x}
            aria-pressed={category === x}
            className={category === x ? 'selected' : ''}
            onClick={() => setCategory(x)}
          >
            {x}
          </button>
        ))}
      </div>
      <CourseTiles items={lessons.filter((x) => category === '全部' || x.category === category)} />
    </>
  )
}
export function LessonPage({ id }: { id: string }) {
  const [done, setDone] = useState(() => readProgress().includes(id)),
    [error, setError] = useState('')
  const l = lessons.find((x) => x.id === id)
  if (!l) return <Missing />
  return (
    <article className="reading">
      <PageTitle back={{ to: 'courses', label: '练习课程' }} title={l.title} desc={l.summary} />
      <div className="article-photo">
        <CourseArtwork art={l.art} />
        <span>
          <BookOpen size={15} />
          {l.category} · {l.minutes} 分钟
        </span>
      </div>
      <ol className="steps lesson-steps">
        {l.steps.map((s) => (
          <li key={s.title}>
            <strong>{s.title}</strong>
            <p>{s.body}</p>
          </li>
        ))}
      </ol>
      <div className="quote">
        <Sparkles size={19} />
        <div>
          <h3>做个小练习</h3>
          <p>{l.exercise}</p>
        </div>
      </div>
      <button
        className={'button ' + (done ? 'secondary' : '')}
        onClick={() => {
          try {
            const progress = readProgress().filter((x) => x !== id)
            localStorage.setItem(progressKey, JSON.stringify(done ? progress : [...progress, id]))
            setDone(!done)
            setError('')
          } catch {
            setError('浏览器未允许保存学习进度。')
          }
        }}
      >
        {done ? <Check size={17} /> : <BookOpen size={17} />}{' '}
        {done ? '已完成 · 撤销标记' : '标记为已完成'}
      </button>
      <Feedback error={error} />
    </article>
  )
}
export function Missing() {
  return (
    <>
      <PageTitle title="找不到这个页面" desc="这个链接可能已经更改。" />
      <a className="button" href="#/">
        回到工作台
        <ArrowRight size={16} />
      </a>
    </>
  )
}
