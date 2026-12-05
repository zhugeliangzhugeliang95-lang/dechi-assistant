export const freeScenes = {
  opener: {
    title: '从对方的一条动态开口',
    opening: '周末去了家小书店，门口有只趴着晒太阳的橘猫。',
    speaker: '虚构动态',
    hint: '从书店和橘猫里挑你自己真好奇的一个。可以问它当时在做什么，也可以说你看图时注意到的细节。',
  },
  smalltalk: {
    title: '接住对方先问的一句',
    opening: '我周末一般找个地方走走，你平常怎么过周末？',
    speaker: '虚构联系人',
    hint: '先用一件你周末真做过的小事回答。想继续时，再问一个和散步有关的小问题。',
  },
  myPost: {
    title: '有人回复了我的朋友圈',
    opening: '看到了你分享的这件事，当时哪个细节让你特别想记下来？',
    speaker: '虚构联系人',
    hint: '翻回你选的那一句。告诉对方当时你看见或做了什么，再补一个只有你知道的细节。',
  },
} as const
export type FreeScene = keyof typeof freeScenes
export interface FreeExchange {
  mine: string
  reply: string
  anchor?: string
  feedbackSource?: 'model' | 'rule'
  feedback: string
  next: string
}
export interface FreeSession {
  version: string
  scene: FreeScene
  detail: string
  turns: number
  recent: FreeExchange[]
  summary: string
  ended: boolean
  expires: number
}
export interface FreeView {
  run: FreeSession | null
}
