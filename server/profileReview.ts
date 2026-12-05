import type { BioReview } from '../shared/learning.ts'

const prompts: [RegExp, string][] = [
  [/音乐|听歌|乐队|吉他|唱片/u, '想想最近重播的一首歌。写下歌名，以及你为什么又点了一次播放。'],
  [/摄影|拍照|相机|胶片/u, '翻一张自己拍的照片，写下当时看见什么、为什么停下来拍。'],
  [
    /做饭|烘焙|下厨|煮|炒|厨房/u,
    '从最近一道自己做过的菜开始，写一个小细节：哪一步做顺了，或下次还想改哪里。',
  ],
  [/跑步|骑行|徒步|运动|打球/u, '回想最近的一次运动，写下途中看到的景色或一个还想再练的动作。'],
  [/阅读|看书|书店|电影|看展/u, '挑一本读过的书、一部电影或一件展品，写下一个还记得的细节。'],
]
const event =
  /第一次|上(?:周|次|个月)|昨天|前天|周[末六日天]|每(?:周|天)|最近|刚(?:刚|学|做|拍|读|看)|正在|练习|学会/u
const activity =
  /煮|做了|炒|烤|骑|拍|淘|跑|爬|剪|编|修|画|弹|练|学|读|翻|逛|看了|种|听了|单曲循环|反复听|重播|打了|拼|游了/u
const detail =
  /《[^》]{1,36}》|番茄|雨棚|黑胶|底片|菜市场|公园|球场|山顶|夕阳|窗台|面包|面条|吉他|鼓点|封面|配方|书架|薄荷|镜头|一(?:张|本|首|段|道|场|次|个)/u
const vagueHook =
  /^(?:都(?:可以|能聊)|什么都(?:行|可以|能聊)|随便(?:聊聊?)?|不知道|聊(?:天|音乐|旅行|美食)|交朋友|有缘再聊)[啊呀吧。！! ]*$/u
export function reviewBio(bio: string, interests: string, hook: string): BioReview {
  const question =
    prompts.find(([pattern]) => pattern.test(bio + ' ' + interests))?.[1] ||
    '想想最近一次出门或在家忙的事，补上你做了什么，以及一个还记得的细节。'
  const hasDetail = activity.test(bio) && (event.test(bio) || detail.test(bio))
  const hasHook =
    hook.trim().length >= 5 &&
    !vagueHook.test(hook.trim()) &&
    (detail.test(hook) ||
      /哪|推荐|怎么|为什么|路线|味道|最喜欢|最近|上次|做法|试过|想学|技巧|歌单|片单|心得/u.test(
        hook,
      ))
  const checks = [
    {
      title: '让别人看到一件你做过的事',
      found: hasDetail,
      suggestion: hasDetail
        ? '简介里找到了动作和时间或物件。读一遍，确认这是你真实经历过的事。'
        : question,
    },
    {
      title: '给愿意回你的人一个话题',
      found: hasHook,
      suggestion: hasHook
        ? '你留下了可以展开的线索。想一下，如果有人问起，你会怎么接第一句。'
        : '在可聊细节里写一个你真的愿意被问起的点，例如一道菜的做法、一段路线，或一首歌里喜欢的声音。',
    },
  ]
  return {
    checks,
    next:
      checks.find((check) => !check.found)?.suggestion ??
      '打开访客预览，把整段读出声，删掉日常说话时不会用的词。',
  }
}
