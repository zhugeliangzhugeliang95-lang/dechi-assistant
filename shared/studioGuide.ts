import type { ProfileSignals, ProfileTask } from './learning.ts'

export interface PhotoMark {
  slot: number
  role: 'portrait' | 'activity' | 'other'
  recent: boolean
  clear: boolean
}
export interface PhotoPick {
  cover: number | null
  activity: number | null
  why: string
  next: string
}
export function normalizedCaption(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
}
export interface MomentCheck {
  action: string
  title: string
  ready: boolean
  next: string
}
export interface StudioSignals {
  portraitChecked: boolean
  plainBio: boolean
  plainHook: boolean
  duplicatePost: boolean
  unfinishedPost: boolean
}

export function textSignals(bio: string, hook: string, interests: string) {
  const labels = interests
    .split(/[、，,；;]/u)
    .map((v) => v.trim())
    .filter(Boolean)
  const parts = bio
    .replace(/^(?:我(?:是个|是|平时|也)?|喜欢|爱好是|爱好|热爱)+/u, '')
    .split(/[、，,和。！!]/u)
    .filter(Boolean)
  const plainBio =
    !!parts.length &&
    parts.every(
      (v) =>
        labels.includes(v.trim()) ||
        /^(?:喜爱|喜欢|热爱)?(?:音乐|美食|电影|旅行|运动|摄影|游戏|看书|读书|生活|交友|交朋友|开心就好)$/u.test(
          v.trim(),
        ),
    )
  const plainHook =
    /^(?:不知道|随便(?:聊聊?)?|什么都行|都可以|都行|有缘再聊|都能聊)[啊呀吧。！! ]*$/u.test(
      hook.trim(),
    )
  return { plainBio, plainHook }
}

export interface BioInterview {
  stage: 'activity' | 'detail' | 'ready'
  prompt: string
  bio?: string
  hook?: string
}

export function profileTasks(p: ProfileSignals, hints?: StudioSignals): ProfileTask[] {
  return [
    {
      title: '选一张认得出你的首图',
      href: '#/profile/photos',
      ready: p.portrait && (hints?.portraitChecked ?? true),
      action:
        p.portrait && hints && !hints.portraitChecked
          ? '第一格已经有图。打开「按用途帮我选实拍」，标出近期、清楚的单人正脸，采用建议后保存到本机。'
          : '找一张最近的单人实拍放到第一格。手头没有，就白天靠窗站半步，请朋友和你说话时拍两张，自己挑一张。',
      check: '缩小到头像大小，自己仍能认出脸。在选片里亲自确认，图片留在本机。',
    },
    {
      title: '用自己常穿的衣服搭一套',
      href: '#/profile/style',
      ready: p.outfitPieces >= 2,
      action:
        p.outfitPieces === 1
          ? '你已经放好一件。补一件平时真会和它一起穿的衣物，再选出门场合和打理头发的时间。'
          : '先选真实的出门场合。在上衣和下装各记一件现有单品，选平时打理头发的时间，照镜子试穿一次。',
      check: '至少两个衣物位置有名称或实拍。发型和实际舒适度由自己确认。',
    },
    {
      title: '补一张正在做事的照片',
      href: '#/profile/photos',
      ready: p.activityPhoto,
      action:
        '从做饭、骑车、看展里挑一件自己真的做过的事，把看得出动作或作品的照片放进「正在做的事」。',
      check: '让朋友只看这张图，说说你在做什么。系统检查的是第三个照片位。',
    },
    {
      title: '写一段别人能接话的介绍',
      href: '#/profile/bio',
      ready:
        p.hasName &&
        p.hasBio &&
        p.hasInterest &&
        p.hasConversationHook &&
        !hints?.plainBio &&
        !hints?.plainHook,
      action: !p.hasBio
        ? '先写自己最近具体做过的一件事，用日常说话的口气写一句。再补昵称、一个兴趣，以及你愿意聊的细节。'
        : hints?.plainBio
          ? '简介里还是大类或标签。打开「用真实经历写简介」，填最近一次具体做了什么，以及最记得的一个细节。'
          : hints?.plainHook
            ? '把“随便聊”换成自己愿意具体回答的一件事。例如最近哪一次拍照让你印象很深？'
            : !p.hasName
              ? '介绍已经有了，补一个愿意被称呼的昵称。'
              : !p.hasInterest
                ? '从简介里找出一件真喜欢的事，填到「我的真实兴趣」。'
                : '在「别人可以从哪件事跟我聊」写一个细节，例如哪段路线最值得停下来。',
      check: '昵称、简介、真实兴趣和可聊细节四项都填好，检查是否只留下了兴趣标签。读给自己听一次。',
    },
    {
      title: '把两条生活动态连起来看',
      href: '#/profile/moments',
      ready: p.moments >= 2 && !hints?.duplicatePost,
      action: hints?.duplicatePost
        ? '有两条配文相同。打开朋友圈编排，改其中一条，写出那一天独有的细节。'
        : hints?.unfinishedPost
          ? '你有一条还没加入编排的草稿。先继续这条，检查配文和首图，再点击「加入朋友圈编排」。'
          : p.moments === 1
            ? '已有一条。再挑另一段日常，例如从完成品换到制作过程，排好首图后加入编排。'
            : '先记一件刚做过的小事，再记一个想留下的瞬间。每条可只配实拍或一句话，加入编排，再从访客视角检查。',
      check: '两条动态已经加入编排。它们可以一直留在自己的工作室。',
    },
  ]
}
