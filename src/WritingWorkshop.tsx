import { useId, useState } from 'react'
import { redact } from '../shared/domain'
import type { BioInterview } from '../shared/studioGuide'
import { useReview } from './TextReview'
import { Feedback } from './ui'
import { ChevronDown, PenLine, Check } from 'lucide-react'

export function WritingWorkshop({
  mode,
  value,
  apply,
  interests = '',
  usePair,
}: {
  mode: 'bio' | 'moment'
  value: string
  apply: (text: string) => void
  interests?: string
  usePair?: (bio: string, hook: string) => void
}) {
  const guided = useReview<BioInterview>()
  const bio = mode === 'bio'
  const name = bio ? '简介' : '配文'
  const [activity, setActivity] = useState('')
  const [detail, setDetail] = useState('')
  const [style, setStyle] = useState(0)
  const group = useId()
  const [previous, setPrevious] = useState<{ before: string; after: string } | null>(null)
  const sentence = (s: string) => (/[。！？!?….”」]$/u.test(s.trim()) ? s.trim() : s.trim() + '。')
  const ready = Boolean(activity.trim() && detail.trim())
  const combined = ready
    ? style === 0
      ? sentence(activity) + sentence(detail)
      : sentence(detail) + (bio ? '平时的我：' : '\n') + sentence(activity)
    : ''
  return (
    <details className="writing-workshop">
      <summary>
        <PenLine size={18} />
        {bio ? '用真实经历写简介' : '从一个细节写配文'}
        <ChevronDown size={17} />
      </summary>
      <div className="writing-body">
        <div className="studio-twocol">
          <label className="field">
            {bio ? '我平时在做什么' : '当天发生了什么'}
            <input
              maxLength={55}
              value={activity}
              onChange={(e) => {
                setActivity(e.target.value)
                guided.clear()
              }}
              placeholder={bio ? '周六早起去菜市场' : '傍晚沿河骑了半小时'}
            />
          </label>
          <label className="field">
            {bio ? '一个只有我会提到的细节' : '最想留下的细节'}
            <input
              maxLength={65}
              value={detail}
              onChange={(e) => {
                setDetail(e.target.value)
                guided.clear()
              }}
              placeholder={bio ? '买菜时最爱问摊主今晚怎么炒' : '回来时桥上的灯刚亮'}
            />
          </label>
        </div>
        {bio && usePair && (
          <div>
            <p>
              点「问我下一步」后，工作区会根据这两句和我的兴趣给出下一个问题，素材完整时可以一起填入简介和可聊细节。
            </p>
            <button
              className="button secondary"
              type="button"
              disabled={guided.pending}
              onClick={() =>
                guided.review('bio-interview', {
                  activity: redact(activity),
                  detail: redact(detail),
                  interests: redact(interests),
                  authorized: true,
                })
              }
            >
              问我下一步
            </button>
            {guided.result && (
              <div role="status">
                <p>{guided.result.prompt}</p>
                {guided.result.bio && guided.result.hook && (
                  <>
                    <p>{guided.result.bio}</p>
                    <p>{guided.result.hook}</p>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        if (guided.result?.bio && guided.result.hook)
                          usePair(guided.result.bio, guided.result.hook)
                      }}
                    >
                      用这两句填入简介和可聊细节
                    </button>
                  </>
                )}
              </div>
            )}
            <Feedback error={guided.error} />
          </div>
        )}
        {ready && (
          <>
            <div className="view-switch" role="group" aria-label={'选择' + name + '写法'}>
              {['先讲事情', '先讲细节'].map((item, i) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={style === i}
                  onClick={() => setStyle(i)}
                >
                  {item}
                </button>
              ))}
            </div>
            <p id={group} className="writing-sample">
              {combined}
            </p>
            <button
              className="button secondary"
              type="button"
              aria-describedby={group}
              disabled={value === combined}
              onClick={() => {
                setPrevious({ before: value, after: combined })
                apply(combined)
              }}
            >
              <Check size={15} />
              {value && value !== combined ? '替换当前' + name : '采用这版' + name}
            </button>
          </>
        )}
        {previous && value === previous.after && (
          <button
            className="text-link"
            type="button"
            onClick={() => {
              apply(previous.before)
              setPrevious(null)
            }}
          >
            撤销这次替换
          </button>
        )}
      </div>
    </details>
  )
}
