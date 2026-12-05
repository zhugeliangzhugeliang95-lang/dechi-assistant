import type { OwnProfile } from './ownProfile'
export const postKinds = [
  '生活现场',
  '兴趣过程',
  '做成的事',
  '开心的小事',
  '朋友与活动',
  '自己的想法',
]
export const shooting = [
  '站在窗边半步处，手机与眼睛齐平，请朋友边和你说话边拍两张；选最像日常自己的那一张。',
  '把相机放在胸口附近，退后拍下从头到鞋的全身。先拍平常就会穿的一套，再换一层外套作比较。',
  '保持做自己事情的动作，让朋友从侧面拍。照片里要看得出你在做什么。',
  '给这次真实出门拍一张环境，再拍一个只有你留意到的细节。',
  '拍下你刚完成的东西，也留下正在做的过程；可以用配文说哪一步花了最多时间。',
  '靠近一个能交代故事的小东西，去掉杂乱的背景，用一句话说明你为什么留下这一刻。',
]
export const referenceCases = [
  {
    title: '一组人物照片怎么选',
    who: 'Bumble 官方',
    desc: '近期本人照、不同景别和真实活动各承担一个作用。',
    url: 'https://support.bumble.com/hc/en-us/articles/34750297130397-Here-s-what-Bumble-data-says-about-adding-photos',
  },
  {
    title: '把日常拍成连续的记录',
    who: 'James_Tu · 少数派',
    desc: '从作者一年每天拍一张的记录里，看日常如何累积出个人印象。',
    url: 'https://sspai.com/post/59067',
  },
  {
    title: '一句简介怎样接得上话',
    who: 'Hinge 官方',
    desc: '用一个具体回答，把活动、喜好和自己的体验说清。',
    url: 'https://hinge.co/newsroom/profile-refresh-guide',
  },
  {
    title: '普通东西怎么拍出细节',
    who: 'Apple · 摄影师作品',
    desc: '看 Ashley Lee 如何用草莓、苏打水和干净的背景完成作品。',
    url: 'https://www.apple.com.cn/newsroom/2022/04/apple-unveils-the-best-photos-from-the-shot-on-iphone-macro-challenge/',
  },
]
const clothes: Record<string, string> = {
  城市日常:
    '拿出你使用频率最高的一条长裤，配一件合身上衣。把人放在熟悉的街区拍，背景里留一点生活线索。',
  周末散步: '先穿一双已经走惯的鞋。轻便的外层和活动自如的裤装，适合边走边拍半身或全身。',
  约咖啡: '选坐下后肩颈也舒服的上衣。靠窗落座，让背景颜色和上衣拉开一点距离。',
  看展或演出: '选择久站舒服的鞋，把随身物品放入轻便小包。可在入场前有自然光的地方留一张全身照。',
}
const mood: Record<string, string> = {
  简单利落: '用相近颜色搭上衣和裤装，整理领口和裤脚，让轮廓干净。',
  自然松弛: '保留原有布料纹理，松开一颗领扣或轻卷袖口，选一个做起来不别扭的动作。',
  有一点个性: '从你常戴的配饰或最喜欢的一种颜色里选一个重点，让它出现在画面里。',
}
export function lookNotes(p: OwnProfile) {
  return {
    outfit: (clothes[p.occasion] || clothes.城市日常) + (mood[p.style] || mood.简单利落),
    hair:
      p.hairTime === '5 分钟'
        ? '沿自己的自然分线梳顺，露出眼睛。用前置相机从正面和侧面各看一次。'
        : '先吹干发根，再沿自然走向整理发尾。拍一张正面、一张侧面，留下下次理发时能直接拿给发型师看的参考。',
  }
}
