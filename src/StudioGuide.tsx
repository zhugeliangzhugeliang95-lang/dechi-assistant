import { useEffect, useState } from 'react'
import type { MomentCheck, PhotoPick, PhotoMark } from '../shared/studioGuide'
import { normalizedCaption } from '../shared/studioGuide'
import { redact } from '../shared/domain'
import { useReview } from './TextReview'
import { Feedback } from './ui'
import type { Moment } from './ownProfile'

export function PhotoGuide({
  photos,
  apply,
}: {
  photos: string[]
  apply: (pick: PhotoPick) => Promise<void>
}) {
  const [marks, setMarks] = useState<Record<number, PhotoMark>>({})
  const [applied, setApplied] = useState('')
  const { result, pending, review, clear, error } = useReview<PhotoPick>()
  useEffect(() => {
    setMarks({})
    clear()
  }, [photos])
  function mark(slot: number): PhotoMark {
    return marks[slot] || { slot, role: 'other', recent: false, clear: false }
  }
  function change(slot: number, patch: Partial<PhotoMark>) {
    setApplied('')
    clear()
    setMarks({ ...marks, [slot]: { ...mark(slot), ...patch } })
  }
  return (
    <details className="review-box">
      <summary>按用途帮我选实拍</summary>
      <p>先看每张小图，勾出你能确认的事实。服务只收到格位和勾选项。</p>
      {photos.map(
        (photo, slot) =>
          photo && (
            <fieldset key={slot}>
              <legend>第 {slot + 1} 格</legend>
              <img
                src={photo}
                width="80"
                height="80"
                style={{ objectFit: 'cover' }}
                alt={'第 ' + (slot + 1) + ' 格候选缩略图'}
              />
              <label className="field">
                照片用途
                <select
                  value={mark(slot).role}
                  onChange={(e) => change(slot, { role: e.target.value as PhotoMark['role'] })}
                >
                  <option value="other">其他或未选</option>
                  <option value="portrait">我本人的单人正脸</option>
                  <option value="activity">能看出我在做什么</option>
                </select>
              </label>
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={mark(slot).recent}
                  onChange={(e) => change(slot, { recent: e.target.checked })}
                />
                这是近期的自己
              </label>
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={mark(slot).clear}
                  onChange={(e) => change(slot, { clear: e.target.checked })}
                />
                缩小后仍看得清主体
              </label>
            </fieldset>
          ),
      )}
      <button
        className="button secondary"
        disabled={pending}
        onClick={() => {
          setApplied('')
          void review('photos', { candidates: photos.flatMap((p, i) => (p ? [mark(i)] : [])) })
        }}
      >
        给我选片建议
      </button>
      {result && (
        <div role="status">
          <p>{result.why}</p>
          <p>{result.next}</p>
          {(result.cover !== null || result.activity !== null) && (
            <button
              className="text-link"
              onClick={async () => {
                try {
                  await apply(result)
                  setApplied('已按建议编排。点「保存到本机」后，新手路线会更新。')
                } catch {
                  setApplied('没有完成，请重新检查这组照片。')
                }
              }}
            >
              采用建议的照片位置
            </button>
          )}
        </div>
      )}
      <Feedback error={error} ok={applied} />
    </details>
  )
}
export function MomentGuide({ draft, moments }: { draft: Moment; moments: Moment[] }) {
  const { result, pending, error, review } = useReview<MomentCheck>()
  const others = moments.filter((m) => m.id !== draft.id)
  const text = normalizedCaption(draft.body)
  return (
    <details className="review-box">
      <summary>这条朋友圈可以发了吗？</summary>
      <p>点击后，只提交这条配文、配图数量和是否与旧配文重复。</p>
      <button
        className="button secondary"
        disabled={pending}
        onClick={() =>
          review('moment-review', {
            authorized: true,
            body: redact(draft.body),
            pictures: draft.pictures.length,
            existing: others.length,
            repeated: !!text && others.some((m) => normalizedCaption(m.body) === text),
          })
        }
      >
        检查这条动态
      </button>
      {result && (
        <div role="status">
          <strong>{result.title}</strong>
          <p>{result.action}</p>
          <p>{result.next}</p>
        </div>
      )}
      <Feedback error={error} />
    </details>
  )
}
