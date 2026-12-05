import { Camera, Image as ImageIcon, MessageCircle, UserRound } from 'lucide-react'
import { interestList, momentPhotos } from './ownProfile'
import type { Moment, OwnProfile } from './ownProfile'

export type ViewMode = '朋友圈' | '社交主页'
export function ProfilePreview({
  profile: p,
  mode,
  sample = false,
  draft,
}: {
  profile: OwnProfile
  mode: ViewMode
  sample?: boolean
  draft?: Moment
}) {
  const cover = p.photos[p.cover] || p.photos.find(Boolean),
    avatar = p.photos[0]
  let feed = p.moments
  if (draft && (draft.body.trim() || draft.pictures.length)) {
    feed = draft.id ? feed.map((m) => (m.id === draft.id ? draft : m)) : [...feed, draft]
  }
  return (
    <article
      className={'personal-preview theme-' + p.theme}
      aria-label={sample ? '虚构案例预览' : '我的主页预览'}
    >
      <div className="personal-cover">
        {cover ? <img src={cover} alt="选择的主页封面" /> : <ImageIcon size={34} />}
        <span>{sample ? '虚构案例' : '仅自己可见的预览'}</span>
      </div>
      <div className="personal-head">
        <div className="personal-avatar">
          {avatar ? <img src={avatar} alt="主页头像" /> : <UserRound />}
        </div>
        <h3>{p.name || '你的昵称'}</h3>
        <p>{p.bio || '你写的个人简介会显示在这里。'}</p>
      </div>
      {mode === '社交主页' ? (
        <div className="personal-details">
          {interestList(p.interests).length > 0 && (
            <div className="interest-chips">
              {interestList(p.interests).map((x, i) => (
                <span key={i}>{x}</span>
              ))}
            </div>
          )}
          {p.intention && <p className="personal-prompt">{p.intention}</p>}
          <div className="personal-gallery">
            {p.photos.filter(Boolean).map((s, i) => (
              <img key={i} src={s} alt={'主页照片 ' + (i + 1)} />
            ))}
          </div>
          {!p.photos.some(Boolean) && (
            <p className="preview-empty">
              <Camera />
              选好的照片会排在这里。
            </p>
          )}
        </div>
      ) : (
        <div className="personal-feed">
          {feed.length ? (
            feed.map((m) => (
              <section key={m.id}>
                <span className="feed-marker" />
                <div>
                  <small>
                    {m.kind}
                    {m === draft && <b className="draft-mark">草稿预览</b>}
                  </small>
                  <p>{m.body}</p>
                  <div className={'feed-images count-' + momentPhotos(p, m).length}>
                    {momentPhotos(p, m).map((src, i) => (
                      <img key={i} src={src} alt={m.kind + '配图 ' + (i + 1)} />
                    ))}
                  </div>
                </div>
              </section>
            ))
          ) : (
            <p className="preview-empty">
              <MessageCircle />
              添加动态后，可以从头到尾翻看整组朋友圈。
            </p>
          )}
        </div>
      )}
    </article>
  )
}
