import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  Aperture,
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Camera,
  Check,
  CheckCheck,
  ChevronRight,
  ClipboardCopy,
  Download,
  Eye,
  Frame,
  Images,
  MessageCircle,
  Pencil,
  Plus,
  Save,
  ScanFace,
  Shirt,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import { decodePhoto } from './photoFiles'
import { copyText, Feedback, Gate, message, useWorkspace } from './ui'
import {
  blankProfile,
  energies,
  interestList,
  momentPhotos,
  loadProfile,
  holdDraft,
  resumeDraft,
  releaseDraft,
  occasions,
  photoRoles,
  storeProfile,
  themes,
} from './ownProfile'
import type { DeviceScope, Moment, OwnProfile, ProfileTheme } from './ownProfile'
import { lookNotes, postKinds, referenceCases, shooting } from './studioContent'
import { PhotoReference } from './PhotoReference'
import { ProfilePreview } from './ProfilePreview'
import type { ViewMode } from './ProfilePreview'
import { exportProfile, exportMaterials } from './profileExport'
const PhotoSlotEditor = lazy(() => import('./PhotoSlotEditor'))
const sections = ['选片与修图', '自我介绍', '穿搭与发型', '朋友圈编排', '对外预览']
const roleIcons = [ScanFace, Shirt, Aperture, Frame, Sparkles, Camera]
const products = [
  {
    n: 'Photofeeler',
    for: '选头像',
    t: '用真人反馈比较自己的几张候选照片。开启测试后，投票者会看到你提交的照片。',
    u: 'https://www.photofeeler.com/faq',
  },
  {
    n: '美图秀秀',
    for: '修实拍',
    t: '在熟悉的中文修图工具中调整照片，导出后可从相册放回主页。',
    u: 'https://www.meituxiuxiu.com/zh-Hans',
  },
  {
    n: 'Whering',
    for: '搭衣服',
    t: '用已有衣物建衣柜、排搭配。也可以在这里记下这一套的单品。',
    u: 'https://whering.co.uk/faq',
  },
  {
    n: 'Later',
    for: '排动态',
    t: '查看完整的信息流如何预览和调序；在本站编排自己的朋友圈草稿。',
    u: 'https://help.later.com/hc/en-us/articles/360043244233-Preview-Your-Feed-With-Your-Visual-Instagram-Planner',
  },
]
function ProductReferences() {
  return (
    <details className="studio-references">
      <summary>
        <BookOpen size={17} />
        看真实产品和公开作品
        <ChevronRight size={16} />
      </summary>
      <div className="reference-grid">
        {products.map((x) => (
          <a key={x.n} href={x.u} target="_blank" rel="noreferrer">
            <small>{x.for} · 外部工具</small>
            <strong>
              {x.n} <ArrowUpRight size={14} />
            </strong>
            <span>{x.t}</span>
          </a>
        ))}
      </div>
      <div className="reference-list">
        {referenceCases.map((x) => (
          <a key={x.url} href={x.url} target="_blank" rel="noreferrer">
            <span>
              {x.who} · {x.title}
            </span>
            <ArrowUpRight size={14} />
          </a>
        ))}
      </div>
    </details>
  )
}
function ModeTabs({ value, change }: { value: ViewMode; change: (x: ViewMode) => void }) {
  return (
    <div className="view-switch" aria-label="预览方式">
      {(['朋友圈', '社交主页'] as const).map((x) => (
        <button key={x} aria-pressed={value === x} onClick={() => change(x)}>
          {x}
        </button>
      ))}
    </div>
  )
}
function stripDraft(p: OwnProfile, i: number) {
  const photos = [...p.photos]
  photos[i] = ''
  return {
    ...p,
    photos,
    moments: p.moments.map((m) => ({ ...m, images: m.images.filter((x) => x !== i) })),
  }
}
function swapPhotos(p: OwnProfile, a: number, b: number) {
  const photos = [...p.photos]
  ;[photos[a], photos[b]] = [photos[b], photos[a]]
  const moved = (n: number) => (n === a ? b : n === b ? a : n)
  return {
    ...p,
    photos,
    cover: moved(p.cover),
    moments: p.moments.map((m) => ({ ...m, images: m.images.map(moved) })),
  }
}
type Props = { p: OwnProfile; put: (p: OwnProfile) => void }
function Album({ p, put }: { p: OwnProfile; put: (p: OwnProfile) => void }) {
  const [slot, setSlot] = useState<number | null>(null),
    [compare, setCompare] = useState(false)
  const [batchBusy, setBatchBusy] = useState(false),
    [batchNote, setBatchNote] = useState(''),
    [batchError, setBatchError] = useState('')
  const latest = useRef(p)
  latest.current = p
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const filled = p.photos.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>挑一组能看见你的照片</h2>
          <p>点一个位置放入实拍，裁切后直接查看主页效果。</p>
        </div>
        <span>{filled.length} / 6</span>
      </div>
      <label className="bulk-picker file-button">
        <Images size={24} />
        <span>
          <strong>{batchBusy ? '正在整理照片…' : '从相册选一组实拍'}</strong>
          <small>可多选 PNG / JPEG，每张最多 16 MB</small>
        </span>
        <Plus size={20} />
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png"
          disabled={batchBusy || filled.length === 6}
          onChange={async (e) => {
            const files = Array.from(e.currentTarget.files || [])
            e.currentTarget.value = ''
            if (!files.length) return
            setBatchBusy(true)
            setBatchError('')
            setBatchNote('')
            const capacity = p.photos.filter((s) => !s).length
            const decoded: string[] = [],
              failures: string[] = []
            for (const f of files) {
              if (!mounted.current || decoded.length === capacity) break
              try {
                decoded.push(await decodePhoto(f))
              } catch (err) {
                failures.push(message(err))
              }
            }
            if (!mounted.current) return
            const current = latest.current
            let added = 0
            const photos = current.photos.map(
              (src) => src || (added < decoded.length ? decoded[added++] : ''),
            )
            if (added) put({ ...current, photos })
            setBatchBusy(false)
            setBatchNote(added ? '已放入 ' + added + ' 张，请核对位置并指定首图。' : '')
            setBatchError(failures[0] || '')
          }}
        />
      </label>
      <Feedback ok={batchNote} error={batchError} />
      <div className="photo-board">
        {photoRoles.map((label, i) => {
          const Icon = roleIcons[i]
          return (
            <button
              key={i}
              className={'album-tile ' + (slot === i ? 'chosen' : '')}
              aria-label={'编辑' + label + '照片'}
              onClick={() => setSlot(i)}
            >
              {p.photos[i] ? <img src={p.photos[i]} alt="" /> : <Icon size={26} />}
              <span>{label}</span>
              <i>{p.photos[i] ? <Pencil size={12} /> : <Plus size={13} />}</i>
            </button>
          )
        })}
      </div>
      {slot !== null && (
        <div className="album-edit">
          <p className="shot-tip">
            <Camera size={17} />
            {shooting[slot]}
          </p>
          <Suspense fallback={<p>正在打开修图工具…</p>}>
            <PhotoSlotEditor
              key={slot + '-' + p.photos[slot].length}
              initial={p.photos[slot]}
              onClose={() => setSlot(null)}
              onUse={(v) => {
                const photos = [...p.photos]
                photos[slot] = v
                put({ ...p, photos })
                setSlot(null)
              }}
            />
          </Suspense>
          {p.photos[slot] && (
            <div className="minor-actions">
              <button
                onClick={() => {
                  put({ ...p, cover: slot })
                  setSlot(null)
                }}
              >
                设为封面
              </button>
              <button
                onClick={() => {
                  put(swapPhotos(p, 0, slot))
                  setSlot(null)
                }}
              >
                设为首图与头像
              </button>
              <button
                disabled={slot === 0}
                onClick={() => {
                  put(swapPhotos(p, slot, slot - 1))
                  setSlot(slot - 1)
                }}
              >
                前移一位
              </button>
              <button
                disabled={slot === 5}
                onClick={() => {
                  put(swapPhotos(p, slot, slot + 1))
                  setSlot(slot + 1)
                }}
              >
                后移一位
              </button>
              <button
                onClick={() => {
                  put(stripDraft(p, slot))
                  setSlot(null)
                }}
              >
                移除这张
              </button>
            </div>
          )}
        </div>
      )}
      <div className="minor-actions">
        <button disabled={filled.length < 2} onClick={() => setCompare(!compare)}>
          <ArrowLeftRight size={15} />
          {compare ? '收起对比' : '并排选首图'}
        </button>
        <a href="https://www.photofeeler.com/index" target="_blank" rel="noreferrer">
          用 Photofeeler 获取真人反馈 <ArrowUpRight size={14} />
        </a>
      </div>
      {slot !== null && p.photos[slot] && (
        <a className="text-link" href={p.photos[slot]} download={'候选照片-' + (slot + 1) + '.jpg'}>
          下载这张候选照片
        </a>
      )}
      {compare && (
        <div className="compare-grid">
          {filled.map((i) => (
            <button
              key={i}
              onClick={() => {
                put(swapPhotos(p, 0, i))
                setCompare(false)
              }}
            >
              <img alt={photoRoles[i]} src={p.photos[i]} />
              <span>选这张做首图</span>
            </button>
          ))}
        </div>
      )}
    </>
  )
}
function StylePanel({ p, put }: Props) {
  const notes = lookNotes(p),
    [error, setError] = useState(''),
    [reading, setReading] = useState(false),
    live = useRef(true),
    latest = useRef(p)
  latest.current = p
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>用你衣柜里的衣服搭一套</h2>
          <p>选实际会去的场合，放入三件自己已经有的单品。</p>
        </div>
        <Shirt />
      </div>
      <div className="studio-twocol">
        <label className="field">
          场合
          <select
            aria-label="场合"
            value={p.occasion}
            onChange={(e) => put({ ...p, occasion: e.target.value })}
          >
            {occasions.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="field">
          想呈现的感觉
          <select
            aria-label="想呈现的感觉"
            value={p.style}
            onChange={(e) => put({ ...p, style: e.target.value })}
          >
            {energies.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="outfit-items">
        {['上衣 / 外套', '下装', '鞋或配饰'].map((x, i) => (
          <label key={x} className="field">
            {x}
            <input
              maxLength={45}
              value={p.wardrobe[i]}
              placeholder={['常穿的牛仔衬衫', '米色直筒裤', '白色帆布鞋'][i]}
              onChange={(e) => {
                const wardrobe = [...p.wardrobe]
                wardrobe[i] = e.target.value
                put({ ...p, wardrobe })
              }}
            />
          </label>
        ))}
      </div>
      <div className="wardrobe-photos">
        {['上衣', '下装', '鞋或配饰'].map((part, i) => (
          <div key={part}>
            <label className="file-button">
              {p.wardrobePhotos[i] ? (
                <img src={p.wardrobePhotos[i]} alt={part + '的实拍'} />
              ) : (
                <Shirt size={19} />
              )}
              <span>{part}实拍</span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                aria-label={'选择' + part + '实拍'}
                disabled={reading}
                onChange={async (e) => {
                  const f = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (!f) return
                  setReading(true)
                  setError('')
                  try {
                    const v = await decodePhoto(f, 420)
                    if (live.current) {
                      const curr = latest.current,
                        photos = [...curr.wardrobePhotos]
                      photos[i] = v
                      put({ ...curr, wardrobePhotos: photos })
                    }
                  } catch (err) {
                    if (live.current) setError(message(err))
                  } finally {
                    if (live.current) setReading(false)
                  }
                }}
              />
            </label>
            {p.wardrobePhotos[i] && (
              <button
                className="text-link"
                onClick={() => {
                  const photos = [...p.wardrobePhotos]
                  photos[i] = ''
                  put({ ...p, wardrobePhotos: photos })
                }}
              >
                移除
              </button>
            )}
          </div>
        ))}
      </div>
      <Feedback error={error} />
      <div className="look-result">
        <h3>这次出门的穿搭</h3>
        {p.wardrobe.some(Boolean) && <strong>{p.wardrobe.filter(Boolean).join(' ＋ ')}</strong>}
        <p>{notes.outfit}</p>
      </div>
      <label className="field">
        平时打理发型的时间
        <select
          aria-label="平时打理发型的时间"
          value={p.hairTime}
          onChange={(e) => put({ ...p, hairTime: e.target.value })}
        >
          <option>5 分钟</option>
          <option>15 分钟</option>
        </select>
      </label>
      <div className="look-result">
        <h3>发型与拍照动作</h3>
        <p>{notes.hair}</p>
      </div>
      <a className="text-link" href="https://whering.co.uk/faq" target="_blank" rel="noreferrer">
        查看 Whering 数字衣柜 <ArrowUpRight size={14} />
      </a>
    </>
  )
}
function MomentsPanel({ p, put }: Props) {
  const [edit, setEdit] = useState<string | null>(null),
    [kind, setKind] = useState(postKinds[0]),
    [body, setBody] = useState(''),
    [images, setImages] = useState<number[]>([]),
    [attachments, setAttachments] = useState<string[]>([]),
    [reading, setReading] = useState(false),
    [fileError, setFileError] = useState(''),
    [note, setNote] = useState('')
  const clear = () => {
    serial.current++
    setReading(false)
    setEdit(null)
    setBody('')
    setImages([])
    setAttachments([])
    setFileError('')
    setKind(postKinds[0])
  }
  const serial = useRef(0)
  useEffect(
    () => () => {
      serial.current++
    },
    [],
  )
  function move(i: number, dir: number) {
    const list = [...p.moments]
    ;[list[i], list[i + dir]] = [list[i + dir], list[i]]
    put({ ...p, moments: list })
  }
  function apply() {
    const row: Moment = {
      id: edit || crypto.randomUUID(),
      kind,
      body: body.trim(),
      images,
      attachments,
    }
    put({
      ...p,
      moments: edit ? p.moments.map((m) => (m.id === edit ? row : m)) : [...p.moments, row],
    })
    clear()
    setNote('已放入朋友圈编排。')
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>把几条朋友圈连起来看</h2>
          <p>每条都用自己的经历，选配图后可以调整整组顺序。</p>
        </div>
        <span>{p.moments.length} / 12</span>
      </div>
      <div className="moment-list">
        {p.moments.map((m, i) => (
          <div className="moment-row" key={m.id}>
            {momentPhotos(p, m).length > 0 ? (
              <img alt="" src={momentPhotos(p, m)[0]} />
            ) : (
              <span className="moment-mark">
                <MessageCircle />
              </span>
            )}
            <div>
              <small>{m.kind}</small>
              <p>{m.body}</p>
              <div className="minor-actions">
                <button
                  aria-label={'复制动态' + (i + 1) + '配文'}
                  onClick={async () => {
                    try {
                      await copyText(m.body)
                      setNote('这条动态的配文已复制。')
                    } catch (e) {
                      setNote(message(e))
                    }
                  }}
                >
                  <ClipboardCopy size={14} />
                  复制配文
                </button>
                <button
                  aria-label={'编辑动态' + (i + 1)}
                  onClick={() => {
                    setEdit(m.id)
                    setKind(m.kind)
                    setBody(m.body)
                    serial.current++
                    setReading(false)
                    setAttachments(m.attachments || [])
                    setFileError('')
                    setImages(m.images)
                    setNote('')
                  }}
                >
                  编辑
                </button>
                <button
                  aria-label={'上移动动态' + (i + 1)}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  aria-label={'下移动动态' + (i + 1)}
                  disabled={i === p.moments.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  aria-label={'移除动态' + (i + 1)}
                  onClick={() => {
                    put({ ...p, moments: p.moments.filter((x) => x.id !== m.id) })
                    if (edit === m.id) clear()
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="post-compose">
        <h3>{edit ? '编辑这条动态' : '新建一条动态'}</h3>
        <label className="field">
          内容类型
          <select aria-label="内容类型" value={kind} onChange={(e) => setKind(e.target.value)}>
            {postKinds.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="field">
          这次发生了什么
          <textarea
            rows={3}
            value={body}
            maxLength={240}
            onChange={(e) => {
              setBody(e.target.value)
              setNote('')
            }}
            placeholder="写一个你真的看到、做了或想留下的细节。"
          />
        </label>
        <label className="button secondary file-button moment-upload">
          <Images size={16} />
          {reading ? '正在准备配图…' : '从相册添加本条配图'}
          <input
            aria-label="从相册添加本条配图"
            type="file"
            multiple
            accept="image/png,image/jpeg"
            disabled={reading || images.length + attachments.length >= 9}
            onChange={async (e) => {
              const files = Array.from(e.currentTarget.files || [])
              e.currentTarget.value = ''
              if (!files.length) return
              const sequence = ++serial.current,
                slots = 9 - images.length - attachments.length
              const added: string[] = [],
                errors: string[] = []
              setReading(true)
              setFileError('')
              setNote('')
              for (const f of files.slice(0, slots)) {
                try {
                  added.push(await decodePhoto(f))
                } catch (err) {
                  errors.push(message(err))
                }
                if (sequence !== serial.current) return
              }
              setAttachments((prev) => [...prev, ...added])
              setFileError(errors[0] || '')
              setNote(files.length > slots ? '这条动态最多配九张，已放入可用的位置。' : '')
              setReading(false)
            }}
          />
        </label>
        {attachments.length > 0 && (
          <div className="attach-grid">
            {attachments.map((src, i) => (
              <button
                type="button"
                key={i}
                aria-label={'移除本条实拍' + (i + 1)}
                onClick={() => setAttachments(attachments.filter((_, n) => n !== i))}
              >
                <img src={src} alt={'本条实拍 ' + (i + 1)} />
                <Trash2 size={13} />
              </button>
            ))}
          </div>
        )}
        {p.photos.some(Boolean) && <p className="export-hint">也可以选用主页照片</p>}
        {p.photos.some(Boolean) && (
          <div className="attach-grid">
            {p.photos.map(
              (s, i) =>
                s && (
                  <button
                    key={i}
                    aria-pressed={images.includes(i)}
                    disabled={
                      reading || (!images.includes(i) && images.length + attachments.length >= 9)
                    }
                    aria-label={'配图' + (i + 1)}
                    onClick={() =>
                      setImages(images.includes(i) ? images.filter((n) => n !== i) : [...images, i])
                    }
                  >
                    <img src={s} alt="" />
                    {images.includes(i) && <Check size={16} />}
                  </button>
                ),
            )}
          </div>
        )}
        <button
          className="button"
          disabled={reading || !body.trim() || (!edit && p.moments.length >= 12)}
          onClick={apply}
        >
          <Plus size={16} />
          {edit ? '更新这条动态' : '加入朋友圈编排'}
        </button>
        {edit && (
          <button className="text-link" onClick={clear}>
            取消编辑
          </button>
        )}
        <Feedback ok={note} error={fileError} />
      </div>
    </>
  )
}
function Basics({ p, put }: Props) {
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>让人一眼认得你</h2>
          <p>写下你真的在做的事，点「看预览」就能看到别人读到的样子。</p>
        </div>
        <UserRound />
      </div>
      <label className="field">
        昵称
        <input
          value={p.name}
          autoComplete="off"
          maxLength={24}
          placeholder="你希望别人怎么称呼你"
          onChange={(e) => put({ ...p, name: e.target.value })}
        />
      </label>
      <label className="field">
        一句真实的介绍
        <textarea
          rows={2}
          value={p.bio}
          maxLength={160}
          placeholder="如：周日清早会骑车去菜市场，最近在练一道拿手菜。"
          onChange={(e) => put({ ...p, bio: e.target.value })}
        />
      </label>
      <label className="field">
        我的真实兴趣
        <input
          value={p.interests}
          maxLength={140}
          placeholder="用顿号分开，例如：骑行、做饭、音乐"
          onChange={(e) => put({ ...p, interests: e.target.value })}
        />
      </label>
      <label className="field">
        别人可以从哪件事跟我聊
        <textarea
          rows={2}
          value={p.intention}
          maxLength={130}
          placeholder="你愿意推荐的路线，或最近遇到的一件小事"
          onChange={(e) => put({ ...p, intention: e.target.value })}
        />
      </label>
    </>
  )
}
function workChecks(p: OwnProfile) {
  return [
    { label: '昵称与简介', done: !!(p.name.trim() && p.bio.trim()), step: 1 },
    { label: '近期本人首图', done: !!p.photos[0], step: 0 },
    { label: '一项真实兴趣', done: !!interestList(p.interests).length, step: 1 },
    { label: '一套自己的穿搭', done: p.wardrobe.filter(Boolean).length >= 2, step: 2 },
    { label: '两条以上生活动态', done: p.moments.length >= 2, step: 3 },
  ]
}
function Workbench({ first, locked }: { first: number; locked: boolean }) {
  const [p, setP] = useState<OwnProfile>(blankProfile),
    [step, setStep] = useState(first),
    [mode, setMode] = useState<ViewMode>('社交主页')
  const [scope, setScope] = useState<DeviceScope | null>(null),
    [rev, setRev] = useState<string | null>(null),
    [hydrated, setHydrated] = useState(false),
    [retry, setRetry] = useState(0)
  const [dirty, setDirty] = useState(false),
    [error, setError] = useState(''),
    [note, setNote] = useState(''),
    [mobilePreview, setMobilePreview] = useState(false)
  const [exporting, setExporting] = useState(false),
    section = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (locked) {
      setHydrated(false)
      setP(blankProfile())
      setScope(null)
      setRev(null)
      setDirty(false)
      setNote('')
      setError('')
      return
    }
    const c = new AbortController()
    setError('')
    loadProfile(c.signal)
      .then(({ scope, record }) => {
        if (c.signal.aborted) return
        setScope(scope)
        const held = resumeDraft(scope.key)
        if (held) {
          setP(held.profile)
          setRev(held.revision)
          setDirty(true)
        } else {
          setP(record?.profile || blankProfile())
          setRev(record?.revision ?? null)
          setDirty(false)
        }
        setHydrated(true)
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e))
      })
    return () => c.abort()
  }, [retry, locked])
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  function put(v: OwnProfile) {
    if (scope) holdDraft(scope.key, rev, v)
    setP(v)
    setDirty(true)
    setNote('')
    setError('')
  }
  function select(n: number) {
    setStep(n)
    if (n === 3) setMode('朋友圈')
    if (n === 0 || n === 1) setMode('社交主页')
    setMobilePreview(false)
    setNote('')
    requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'start' }))
  }
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  async function save() {
    if (!scope || savingRef.current) return false
    savingRef.current = true
    setSaving(true)
    try {
      const nextRevision = await storeProfile(scope, p, rev)
      setRev(nextRevision)
      const pending = resumeDraft(scope.key)
      if (pending && pending.profile !== p) {
        holdDraft(scope.key, nextRevision, pending.profile)
        setDirty(true)
        setNote('已保存。还有刚加入的修改，可再次保存。')
        return true
      }
      if (pending) releaseDraft()
      setDirty(false)
      setError('')
      setNote('已保存到这个浏览器，下次打开能继续编辑。')
      return true
    } catch (e) {
      setError(message(e))
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const checks = workChecks(p)
  const showStudy = step === 0 && !p.photos.some(Boolean) && !mobilePreview
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>我的形象工作室</h1>
          <p>先整理自己的照片、简介和朋友圈，再从对方的一句原话开始聊天。</p>
        </div>
        <div className="studio-save">
          <small>
            {locked
              ? '尚未放入个人素材'
              : dirty
                ? '有未保存的修改'
                : rev
                  ? '已保存至本机'
                  : '当前为临时草稿'}
          </small>
          <button
            className="button secondary"
            disabled={!hydrated || !dirty || saving}
            onClick={save}
          >
            <Save size={16} />
            保存到本机
          </button>
        </div>
      </header>
      {locked && (
        <div id="studio-access">
          <Gate compact>{null}</Gate>
        </div>
      )}
      <nav className="studio-stages" aria-label="个人形象步骤">
        {sections.map((s, i) => (
          <button key={s} aria-current={step === i ? 'step' : undefined} onClick={() => select(i)}>
            <small>{String(i + 1).padStart(2, '0')}</small>
            {s}
          </button>
        ))}
      </nav>
      <div className="studio-work">
        <div className="studio-editor" ref={section}>
          {!hydrated && !locked ? (
            <>
              <p role="status">{error ? '暂时无法读取本机草稿。' : '正在打开你的工作区…'}</p>
              {error && (
                <button className="button secondary" onClick={() => setRetry((v) => v + 1)}>
                  重新读取
                </button>
              )}
            </>
          ) : (
            <fieldset disabled={locked || saving}>
              {step === 0 ? (
                <Album p={p} put={put} />
              ) : step === 1 ? (
                <Basics p={p} put={put} />
              ) : step === 2 ? (
                <StylePanel p={p} put={put} />
              ) : step === 3 ? (
                <MomentsPanel p={p} put={put} />
              ) : (
                <>
                  <div className="section-heading">
                    <div>
                      <h2>发布前，像访客一样看一遍</h2>
                      <p>切换朋友圈和社交主页，检查每张照片和每条动态。</p>
                    </div>
                    <Eye />
                  </div>
                  <div className="review-checks">
                    {checks.map((c) => (
                      <button key={c.label} onClick={() => select(c.step)}>
                        {c.done ? <CheckCheck size={17} /> : <Plus size={17} />}
                        <span>{c.label}</span>
                        <small>{c.done ? '已准备' : '去补充'}</small>
                      </button>
                    ))}
                  </div>
                  <div className="minor-actions">
                    {(Object.keys(themes) as ProfileTheme[]).map((t) => (
                      <button
                        key={t}
                        aria-pressed={p.theme === t}
                        onClick={() => put({ ...p, theme: t })}
                      >
                        {themes[t]}
                      </button>
                    ))}
                  </div>
                  <ModeTabs value={mode} change={setMode} />
                  <p className="export-hint">
                    素材包按动态分好配文和照片，可在自己使用的平台逐条发布。
                  </p>
                  <div className="form-actions">
                    <button
                      className="button"
                      disabled={
                        exporting ||
                        !(
                          p.name ||
                          p.bio ||
                          p.interests ||
                          p.intention ||
                          p.photos.some(Boolean) ||
                          p.moments.length ||
                          p.wardrobe.some(Boolean) ||
                          p.wardrobePhotos.some(Boolean)
                        )
                      }
                      onClick={async () => {
                        setExporting(true)
                        try {
                          await exportMaterials(p)
                          setNote('已导出独立的照片、简介和每条朋友圈的配文。')
                        } catch (e) {
                          setError(message(e))
                        } finally {
                          setExporting(false)
                        }
                      }}
                    >
                      <Download size={16} />
                      导出发布素材包
                    </button>
                    <button
                      className="button secondary"
                      disabled={
                        exporting ||
                        !(p.name || p.bio || p.photos.some(Boolean) || p.moments.length)
                      }
                      onClick={async () => {
                        setExporting(true)
                        try {
                          await exportProfile(p, mode)
                          setNote('已导出当前预览的 PNG 图片。')
                        } catch (e) {
                          setError(message(e))
                        } finally {
                          setExporting(false)
                        }
                      }}
                    >
                      <Download size={16} />
                      导出当前预览
                    </button>
                    <button
                      className="button secondary"
                      disabled={!p.bio}
                      onClick={async () => {
                        try {
                          await copyText(p.bio)
                          setNote('简介已复制。')
                        } catch (e) {
                          setError(message(e))
                        }
                      }}
                    >
                      <ClipboardCopy size={15} />
                      复制简介
                    </button>
                  </div>
                  <div className="ready-for-chat">
                    <h3>主页准备好了，再开始认识人</h3>
                    <a className="text-link" href="#/new">
                      认识新人 · 选平台 <ArrowRight size={15} />
                    </a>
                    <a className="text-link" href="#/analyze/contact">
                      已有联系人 · 分析资料 <ArrowRight size={15} />
                    </a>
                  </div>
                </>
              )}
              {step < 4 && (
                <div className="studio-next">
                  <button className="button" onClick={() => select(step + 1)}>
                    下一步 · {sections[step + 1]} <ArrowRight size={16} />
                  </button>
                  <button
                    className="text-link"
                    onClick={() => {
                      setMobilePreview((v) => !v)
                      requestAnimationFrame(() =>
                        document.querySelector('.studio-peek')?.scrollIntoView({ block: 'start' }),
                      )
                    }}
                  >
                    <Eye size={16} />
                    看预览
                  </button>
                </div>
              )}
            </fieldset>
          )}
          <Feedback error={error} ok={note} />
        </div>
        <aside
          className={
            'studio-peek ' +
            (showStudy ? 'is-reference' : mobilePreview || step === 4 ? 'shown' : '')
          }
        >
          {showStudy ? (
            <PhotoReference onPreview={() => setMobilePreview(true)} />
          ) : (
            <>
              <div className="peek-head">
                <span>
                  <Eye size={16} />
                  访客视角
                </span>
                <ModeTabs value={mode} change={setMode} />
              </div>
              <ProfilePreview profile={p} mode={mode} />
              {step === 0 && !p.photos.some(Boolean) && (
                <button className="text-link" onClick={() => setMobilePreview(false)}>
                  回到拍摄参考
                </button>
              )}
            </>
          )}
        </aside>
      </div>
      <ProductReferences />
      <div className="studio-footer-links">
        <a href="#/new" aria-label="七个平台指南">
          认识新人 · 七个平台指南 <ArrowUpRight size={14} />
        </a>
        <a href="#/courses">
          全部课程 <ArrowUpRight size={14} />
        </a>
        <a href="#/analyze/contact">
          已有联系人 <ArrowRight size={14} />
        </a>
      </div>
    </>
  )
}
export default function ProfileStudio({ first = 0 }: { first?: number }) {
  const { status } = useWorkspace()
  return <Workbench first={first} locked={!status?.adult} />
}
