import { useState } from 'react'
import { ArrowUpRight, Eye } from 'lucide-react'

const studies = [
  {
    photo: 'window',
    title: '窗边的人像',
    role: '自然光人像',
    author: 'abdullah ali',
    alt: '摄影作品，靠窗的人回头望向相机，面部一侧被窗光照亮。',
    tip: '让窗户在你侧前方，镜头与眼睛齐平。试着跟拍照的人聊一句，再看向镜头。',
    url: 'https://unsplash.com/photos/a-man-looking-out-a-window-a03K4-UJqVE',
  },
  {
    photo: 'street',
    title: '走动中的穿搭',
    role: '全身穿搭',
    author: 'Josh Duke',
    alt: '摄影作品，穿深色夹克和长裤的人正走过街道，衣服的长度和层次清楚可见。',
    tip: '穿平时会出门的那一套，请朋友站在侧前方连拍几张。选动作自然、裤脚和鞋都入镜的一张。',
    url: 'https://unsplash.com/photos/a-man-walking-across-a-street-while-wearing-a-jacket-303qNCGFtLU',
  },
  {
    photo: 'coffee',
    title: '留下正在做的事',
    role: '兴趣现场',
    author: 'Gaia&Co',
    alt: '摄影作品，一只手正拿壶冲咖啡，热气在侧光中清晰可见。',
    tip: '拍手正在做的动作，把用到的物件也留在画面里。配文写下这一次最难或最好玩的一步。',
    url: 'https://unsplash.com/photos/someone-is-making-coffee-by-pouring-hot-water-frP4Myn3St4',
  },
]
export function PhotoReference({ onPreview }: { onPreview: () => void }) {
  const [current, setCurrent] = useState(0)
  const study = studies[current]
  return (
    <section className="photo-study" aria-label="摄影师实拍参考">
      <div className="peek-head">
        <h2>拍摄参考</h2>
        <button className="text-link" onClick={onPreview}>
          <Eye size={14} />
          看我的预览
        </button>
      </div>
      <figure className={'study-figure study-' + study.photo}>
        <img
          src={'/reference/' + study.photo + '.jpg'}
          alt={study.alt}
          width={860}
          height={study.photo === 'window' ? 573 : study.photo === 'street' ? 1289 : 1525}
        />
        <figcaption>
          <span>摄影师作品</span>
          <a href={study.url} target="_blank" rel="noreferrer">
            {study.author} <ArrowUpRight size={13} />
          </a>
        </figcaption>
      </figure>
      <div className="study-note">
        <h3>{study.title}</h3>
        <p>{study.tip}</p>
      </div>
      <div className="study-select" aria-label="选择拍摄示范">
        {studies.map((s, i) => (
          <button key={s.photo} onClick={() => setCurrent(i)} aria-pressed={current === i}>
            {s.role}
          </button>
        ))}
      </div>
    </section>
  )
}
