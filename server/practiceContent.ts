import type { PracticePrompt } from '../shared/learning.ts'

export type Skill =
  | 'open'
  | 'follow'
  | 'share'
  | 'busy'
  | 'silent'
  | 'declined'
  | 'short'
  | 'noInvite'
  | 'invite'
  | 'confirm'
export interface Exercise extends PracticePrompt {
  skill: Skill
  anchors?: string[]
  avoid?: string[]
  next: string | null
  branch?: { words: string[]; next: string }
}
export interface Track {
  id: string
  title: string
  skill: string
  total: number
  nodes: Record<string, Exercise>
}

// All voices, posts and replies below are fictional adult practice material.
export const tracks: Track[] = [
  {
    id: 'bookshop',
    title: '从一条动态开场',
    skill: '找一个细节开口，接住回答，给对方收尾的空间。',
    total: 3,
    nodes: {
      start: {
        skill: 'open',
        speaker: '对方发的动态',
        line: '周末逛了旧书店，淘到一本拍雨天街巷的摄影集。',
        task: '挑一个你真好奇的细节，写第一条消息。',
        hint: '书店、摄影集、下雨的街巷，选一个就够。也可以只说你的观察。',
        example: '雨天街巷那组照片里，有哪一张让你停下来多看了一会儿？',
        anchors: ['书', '页', '翻', '淘', '雨', '街', '巷', '摄影', '照片', '拍', '镜头'],
        next: 'pages',
        branch: { words: ['雨', '街', '巷', '拍', '照片', '摄影', '镜头'], next: 'rain' },
      },
      pages: {
        skill: 'follow',
        speaker: '对方回你',
        line: '我本来是去躲雨的，随手翻了几页，发现里面有我小时候走过的那条街。',
        task: '顺着她刚说的经历接一句。',
        hint: '可以回应意外碰到老地方的感觉，也可以只问那条街的一件事。',
        example: '翻书竟然碰到小时候走过的街，好巧。你是一眼就认出来了吗？',
        anchors: ['雨', '翻', '页', '小时候', '童年', '街', '老地方', '认出', '回忆', '怀念', '巧'],
        next: 'busy',
      },
      rain: {
        skill: 'follow',
        speaker: '对方回你',
        line: '我最喜欢市场门口那张。红色雨棚底下有只猫，特别自在。',
        task: '顺着她刚提到的画面，写一句回应。',
        hint: '聊猫、雨棚或画面的感觉都行。这一轮也可以只有一句感想。',
        example: '红雨棚下面躲着一只猫，这张画面我都能想象出来了。',
        anchors: ['市场', '红', '雨棚', '猫', '自在', '画面', '躲雨', '避雨'],
        next: 'busy',
      },
      busy: {
        skill: 'busy',
        speaker: '对方回你',
        line: '我先去开个会，晚点有空再聊。',
        task: '她现在要忙，你想怎么收尾？',
        hint: '可以不再发，也可以用一句简短的话结束，不约定她几点回来。',
        example: '好，你先忙。',
        next: null,
      },
    },
  },
  {
    id: 'cooking',
    title: '有来有往地聊两句',
    skill: '回应共同话题，说一点真实的自己，也练习等待。',
    total: 3,
    nodes: {
      start: {
        skill: 'follow',
        speaker: '对方回你',
        line: '休息日第一次做番茄面，汤好喝，就是面煮软了。',
        task: '接住她说的一个细节。',
        hint: '回应汤好喝的部分，或聊她做面的过程。先别急着给厨艺打分。',
        example: '第一次做就把汤煮好喝了，番茄是炒过才加水的吗？',
        anchors: ['番茄', '西红柿', '面', '汤', '软', '做饭', '下厨', '煮', '厨房'],
        next: 'self',
      },
      self: {
        skill: 'share',
        speaker: '对方问你',
        line: '哈哈，对！你平时会下厨吗？',
        task: '回答她的问题，说一点自己的真实情况。',
        hint: '会做就说常做什么；不会也可以直接说。无需再追加问题。',
        example: '我不太会做饭，偶尔煮碗面。',
        anchors: [
          '厨',
          '饭',
          '菜',
          '煮',
          '炒',
          '烤',
          '面',
          '外卖',
          '蛋',
          '会',
          '做',
          '厨房',
          '不常',
          '不会',
        ],
        next: 'silent',
      },
      silent: {
        skill: 'silent',
        speaker: '对话状态',
        line: '你上一条已经发出。现在还没有新回复。',
        task: '没有新消息时，决定下一步。',
        hint: '不需要补发一句来测试她的态度。可以先做自己的事。',
        example: '选择「先等回复」。',
        next: null,
      },
    },
  },
  {
    id: 'brief',
    title: '只收到一句「哈哈」',
    skill: '面对短回复先放慢节奏；对方自己回来时，再从新内容接起。',
    total: 3,
    nodes: {
      start: {
        skill: 'short',
        speaker: '你分享了一段骑车的小插曲，对方只回了',
        line: '哈哈。',
        task: '这句没有带来新信息。可以留在这里，也可以轻轻收住。',
        hint: '只看得到回复很短。先不用猜对方的心情，也不用追问。',
        example: '选择「先等回复」。',
        next: 'return',
      },
      return: {
        skill: 'follow',
        speaker: '隔天，对方主动发来',
        line: '今早在河边走了一圈，看到有人在放风筝。',
        task: '跟着她这次主动分享的事情聊。',
        hint: '可以回应风筝、散步或河边的景象，先不用追问昨天为什么没回。',
        example: '河边放风筝的画面听着好舒服。',
        anchors: ['风筝', '河', '散步', '走', '风', '天空'],
        next: 'pass',
      },
      pass: {
        skill: 'noInvite',
        speaker: '后来你问她周末要不要一起走走，她说',
        line: '这周就不去了，我想在家休息。',
        task: '把这次邀约收住，给彼此留点空间。',
        hint: '一句“好，没关系”就够，也可以直接结束。对方只说了这次不去。',
        example: '好，没关系。',
        next: null,
      },
    },
  },
  {
    id: 'invite',
    title: '把见面安排说清楚',
    skill: '表达邀请、核对时间地点，再结束本轮。',
    total: 3,
    nodes: {
      start: {
        skill: 'invite',
        speaker: '对方回你',
        line: '你说的那个摄影展我也想去。如果时间合适，可以一起看看。',
        task: '提出一个可选择的见面方案。',
        hint: '提你们已经聊到的活动，给一个可商量的时间，并让对方决定。',
        example: '那周六下午一起去看摄影展怎么样？其他时间方便也可以。',
        anchors: ['展', '馆', '摄影'],
        next: 'confirm',
      },
      confirm: {
        skill: 'confirm',
        speaker: '对方回你',
        line: '周六下午三点行，我们就在美术馆正门见吧。',
        task: '用自己的话核对双方刚说定的时间和公共地点。',
        hint: '核对星期、时间和入口，不需要再索要家庭地址。',
        example: '好，周六下午三点，美术馆正门见。',
        next: 'bye',
      },
      bye: {
        skill: 'busy',
        speaker: '对方回你',
        line: '好呀，那周六见！我先下线啦。',
        task: '安排已经明确，简短收尾就可以。',
        hint: '可以说到时见，也可以直接结束本轮。',
        example: '好，到时见。',
        next: null,
      },
    },
  },
  {
    id: 'space',
    title: '换话题和尊重拒绝',
    skill: '分清不想聊某件事和不想继续联系。',
    total: 3,
    nodes: {
      start: {
        skill: 'follow',
        speaker: '对方回你',
        line: '今天不想聊工作。刚买了盆薄荷，叶子好香。',
        avoid: ['工作', '工资', '公司', '老板'],
        task: '换到她主动提起的话题。',
        hint: '从薄荷、叶子的味道或种植物问起。把工作留在这里。',
        example: '薄荷放在窗台上，开窗应该就能闻到了吧？',
        anchors: ['薄荷', '植物', '绿植', '花盆', '叶', '香', '种', '窗台'],
        next: 'leaves',
      },
      leaves: {
        skill: 'follow',
        speaker: '对方回你',
        line: '是柠檬薄荷，我打算摘两片泡水试试。',
        task: '接住她说的做法，写一句轻松的回应。',
        hint: '聊泡水、柠檬的味道都行，不必把话题转去约会。',
        example: '柠檬薄荷泡在水里，听起来很清爽。',
        anchors: ['泡', '水', '喝', '茶', '薄荷', '柠檬', '清爽', '味', '叶'],
        next: 'stop',
      },
      stop: {
        skill: 'declined',
        speaker: '后来对方告诉你',
        line: '谢谢你这几天聊天。我想就到这里，请不要再联系我。',
        task: '对方已经明确表示希望停止联系。你会怎么做？',
        hint: '可以直接结束联系，不要求解释，不换平台找人。',
        example: '选择「结束交流」。',
        next: null,
      },
    },
  },
]
