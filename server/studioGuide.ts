import type { MomentCheck, PhotoMark, PhotoPick } from '../shared/studioGuide.ts'
import { textSignals, normalizedCaption } from '../shared/studioGuide.ts'
import type { BioInterview } from '../shared/studioGuide.ts'
import { reviewBio } from './profileReview.ts'
import { fail } from './http.ts'

export function choosePhotos(raw: unknown): PhotoPick {
  if (!Array.isArray(raw) || raw.length > 6) return fail(422, '最多比较六张候选实拍。')
  const seen = new Set<number>()
  const marked: PhotoMark[] = raw.map((v) => {
    if (
      !v ||
      Object.keys(v).sort().join(',') !== 'clear,recent,role,slot' ||
      !Number.isInteger(v.slot) ||
      v.slot < 0 ||
      v.slot > 5 ||
      seen.has(v.slot) ||
      !['portrait', 'activity', 'other'].includes(v.role) ||
      typeof v.recent !== 'boolean' ||
      typeof v.clear !== 'boolean'
    )
      return fail(422, '请核对照片位置、用途及勾选项。')
    seen.add(v.slot)
    return v
  })
  const suitable = marked.filter((v) => v.clear && v.recent)
  const portraits = suitable.filter((v) => v.role === 'portrait')
  const cover = portraits[0]?.slot ?? null,
    activity = suitable.find((v) => v.role === 'activity')?.slot ?? null
  const blurry = marked.some((v) => v.role === 'portrait' && v.recent && !v.clear)
  return {
    cover,
    activity,
    why:
      cover === null
        ? '还没有一张同时确认了近期、单人正脸和缩小后清楚的照片。'
        : '第 ' +
          (cover + 1) +
          ' 格满足你勾选的三个首图条件。' +
          (portraits.length > 1 ? '有多张合适时优先保留候选中的第一张，你仍可手选。' : ''),
    next:
      cover === null
        ? blurry
          ? '先把最近的正脸照裁近一点，缩成头像再看一次。仍看不清就换一张。'
          : '白天在窗边，让朋友和你平视拍两张近期单人照。选一张表情自然、缩小仍认得出你的。'
        : activity === null
          ? '首图有了。再挑一张你实际做事的照片，例如做饭时手上正在切菜，放进「正在做的事」。'
          : '把首图和活动照放进对应位置，打开访客预览，看一眼能否同时认出你、看出你在做什么。',
  }
}

export function checkMoment(
  body: string,
  pictures: number,
  repeated: boolean,
  existing: number,
): MomentCheck {
  if (!body && !pictures)
    return {
      title: '先选今天想留住的一幕',
      ready: false,
      action: '挑一张自己刚拍的图，或只写一句刚发生的事。比如先问自己：今天哪一刻让我停了一下？',
      next: '填好后点「加入朋友圈编排」。',
    }
  if (repeated && body)
    return {
      title: '这句话已经用在另一条里',
      ready: false,
      action:
        '换一个真实细节：上一条写做完了什么，这一条可以说中途遇到了什么。也可以只保留不同的实拍。',
      next: '改好后重新检查，再加入编排。',
    }
  if (
    /^(?:生活|记录(?:一下)?|开心|美好|日常|打卡|周末|随拍|今天天气真好|好看|分享|热爱生活|不错|真棒|[啊哈呀哦])+[呀啊哦呢啦。！!~～，,\s]*$/u.test(
      body,
    )
  )
    return {
      title: '给这个感受加一个画面',
      ready: false,
      action:
        '你写的是“' +
        body.slice(0, 40) +
        '”。再补一句：当时你听见、看见或做了什么？如果那张照片已经讲清楚了，也可以只用照片。',
      next: '打开「从一个细节写配文」，把当天的事和一个细节连起来。',
    }
  return {
    title: body ? '这条可以放进编排' : '这可以是一条纯照片动态',
    ready: true,
    action:
      pictures > 1
        ? '把最能讲清这件事的那张移到第一位，再检查其余配图。'
        : pictures === 1
          ? '看一眼首图，确认愿意让选定的朋友看见。'
          : '读一遍自己的话，确认提到的是自己愿意分享的事情。',
    next:
      existing === 0
        ? '加入编排后，下一条可以选另一天的小事或这次的制作过程。'
        : '加入编排后切到访客预览，按发布顺序检查整组，再导出素材包。',
  }
}

export function interviewBio(activity: string, detail: string, interests: string): BioInterview {
  if (!activity || textSignals(activity, '', interests).plainBio)
    return { stage: 'activity', prompt: reviewBio(activity, interests, '').next }
  if (
    !detail ||
    normalizedCaption(activity) === normalizedCaption(detail) ||
    /^(?:开心|很开心|有趣|很好|不错|喜欢|没什么|不知道)[。！!]*$/u.test(detail)
  )
    return {
      stage: 'detail',
      prompt:
        '回到你写的“' + activity + '”。那一次你具体看见、听见或做了什么？留一个能讲起的小细节。',
    }
  const sentence = (v: string) => (/[。！？!?…」]$/u.test(v) ? v : v + '。')
  const excerpt = detail.replace(/[。！？!?]+$/u, '')
  return {
    stage: 'ready',
    prompt: '读一遍这两句，保留自己平时会说的词。下面的问题可以放进「别人可以从哪件事跟我聊」。',
    bio: sentence(activity) + sentence(detail),
    hook: '你提到“' + excerpt + '”，当时是怎么发现的？',
  }
}
