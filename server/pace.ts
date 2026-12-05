import type { ReplyState } from '../shared/learning.ts'

// Classify explicit requests or reported delivery status, not sentiment or interest in a person.
const stopContact =
  /(?:别|不要|不用|不必|停止)(?:再|继续)?(?:联系|找我|给我发|发消息|私信)|别发了|请勿打扰|不想被打扰|不想(?:认识你|再聊(?:了|下去|[。！!\s]|$))|不想继续(?:了|下去|聊天(?:了|[。！!\s]|$)|聊(?:了|下去|[。！!\s]|$)|联系|认识|[。！!\s]|$)|不想聊(?:了|天了|天[。！!\s]|天$)|(?:对你|对这段关系)不感兴趣|(?:^|[：:，。\n])\s*(?:我)?不感兴趣[。！!\s]*$/u
const noInvite =
  /不想(?:见面|赴约|约会|谈恋爱)|不考虑见面|不想约|暂时不约|(?:这次|周末|(?:这|本)?周[一二三四五六日天](?:晚上?|上午|下午)?|这周|今天)(?:就|还是)?(?:先)?(?:算了|不去了|不行|不了|不约|去不了|没空)|(?:这次|见面|邀请|邀约).{0,4}拒绝了|这次先不了|先不了/u
const silent =
  /^(?:[（(]?(?:状态|对话状态|我补充|补充说明)[）)]?\s*[：:]?\s*)?(?:(?:对方|她|他)(?:现在|目前|一直|暂时|还|也|仍|这几天|到现在|至今)*(?:没有|没|未)(?:回我|回复|回信|回消息|回音|回)|(?:消息)?已读未回|(?:现在|目前|暂时|一直|还|仍)*(?:没有|未有|没收到)(?:新的?|对方的)?回复)(?:[。！!，,\s]|$)/u
const steppingAway =
  /(?:我|现在|这会儿)(?:得|要|先|正在|在|有点)?(?:开会|去开会|去忙|忙着|忙[，。！!\s]|下线|去睡|得走)|(?:晚点|改天|下次|回头|有空)再聊|先忙了/u

// A person may decline one subject or plan and immediately ask about another.
export function continuedQuestion(source: string) {
  const turn = source.trim().split(/\n+/u).at(-1)?.trim() || ''
  if (/^(?:我|我方|本人)[：:]/u.test(turn) || stopContact.test(turn)) return ''
  const pivot = /[。！!，,；;]\s*(?:不过|对了|话说|但是|说起来|换个话题)[，,、 ]*/u.exec(turn)
  if (!pivot) return ''
  const first = turn.slice(0, pivot.index),
    next = turn.slice(pivot.index + pivot[0].length).trim()
  const movesOn =
    noInvite.test(first) || /不想.{0,5}(?:聊|提|谈)|不方便.{0,4}(?:聊|说)|不感兴趣/u.test(first)
  return movesOn && /[？?]|(?:吗|呢|来着)[。！! ]*$/u.test(next) ? next : ''
}

export function conversationPace(source: string): ReplyState {
  if (stopContact.test(source)) return 'declined'
  const latest = source.trim().split(/\n+/).filter(Boolean).at(-1)?.trim() || ''
  if (/^(?:我|我方|本人)[：:]/u.test(latest)) return 'open'
  if (continuedQuestion(latest)) return 'open'
  if (noInvite.test(latest)) return 'noInvite'
  if (silent.test(latest)) return 'silent'
  if (steppingAway.test(latest)) return 'busy'
  return 'open'
}

export function replyState(value: unknown): value is ReplyState {
  return (
    value === 'open' ||
    value === 'busy' ||
    value === 'noInvite' ||
    value === 'silent' ||
    value === 'declined'
  )
}
export function effectivePace(source: string, declared: ReplyState): ReplyState {
  const actual = conversationPace(source)
  if (actual === 'declined' || declared === 'declined') return 'declined'
  if (actual === 'silent' || declared === 'silent') return 'silent'
  if (actual === 'noInvite' || declared === 'noInvite') return 'noInvite'
  if (actual === 'busy' || declared === 'busy') return 'busy'
  return 'open'
}
