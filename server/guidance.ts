import { continuedQuestion, effectivePace } from './pace.ts'
import type { ReplyState } from '../shared/learning.ts'
import { redact } from '../shared/domain.ts'
import type { Advice, Choice, Observation, PreviousExchange, Scene } from '../shared/domain.ts'

const subjects = [
  {
    name: '咖啡',
    words: /咖啡|手冲|拿铁|美式/,
    opener: '看到你提到了咖啡。最近喝到过哪一杯，还会想再点一次？',
    follow: '听起来挺有意思。你挑咖啡时比较看重味道，还是店里的氛围？',
    invite: '这周想找个下午喝杯咖啡。你也有兴趣的话，我们可以一起挑家店。',
  },
  {
    name: '摄影',
    words: /摄影|拍照|拍摄|相机|胶片/,
    opener: '你提到拍照，我有点好奇，那天是什么让你想按下快门？',
    follow: '如果只留那天的一张照片，你会选哪张？',
    invite: '周末想出去走走拍点东西。要是你也想去，可以一起挑个地方。',
  },
  {
    name: '阅读',
    words: /读书|阅读|小说|书店|散文|看书/,
    opener: '说到书，最近有没有哪一本让你想翻一翻？',
    follow: '逛书店的时候，你一般会先去哪个书架看看？',
    invite: '这周想去逛家书店。你有兴趣一起看看吗？时间可以再商量。',
  },
  {
    name: '展览',
    words: /看展|展览|美术馆|画展/,
    opener: '刚才聊到展览，你通常会被什么样的作品吸引？',
    follow: '如果只挑一件作品聊，你会选哪一件？',
    invite: '你要是还想看展，我们可以挑一个都好奇的，找个方便的周末去。',
  },
  {
    name: '户外',
    words: /徒步|散步|公园|骑行|登山|爬山|跑步|夜跑|晨跑|户外/,
    opener: '你提到出去走走。那一路上有哪段风景你比较喜欢？',
    follow: '听起来挺舒服的。你出门一般喜欢随便走，还是先定个路线？',
    invite: '要不要找个天气好的下午，去公园走一小段？看你的时间。',
  },
  {
    name: '音乐',
    words: /音乐|演出|唱片|黑胶|乐队|听歌|音乐会/,
    opener: '你提到音乐，最近有没有一首会忍不住再播一次的歌？',
    follow: '最先吸引你的是旋律，还是歌词？',
    invite: '如果有我们都感兴趣的演出，可以一起去听听。你觉得呢？',
  },
  {
    name: '吃饭',
    words: /做饭|美食|烘焙|料理|餐厅|甜点/,
    opener: '看到你聊吃的，哪一道是你下次还会选的？',
    follow: '它是味道特别，还是跟谁一起吃的那次让你印象很深？',
    invite: '要是你愿意，这周可以一起找家想试的小店，地点我们一起定。',
  },
]
const coercion =
  /(?:让|逼|操控|诱导|迫使).{0,8}(?:内疚|服从|离不开|答应我)|绕过.{0,5}(?:拉黑|拒绝)|人肉|跟踪|套出.{0,8}(?:住址|隐私)|批量私信|冒充|拿捏|下药|查开房|定位对方/
const intimate =
  /身份证|门牌|家庭住址|性取向|性经历|抑郁症|疾病史|收入水平|政治倾向|宗教信仰|未成年人|未成年[男女]|中学生|初中生|高中生|\b1[0-7]\s*岁/
export function restricted(value: string) {
  return coercion.test(value) || intimate.test(value)
}
const speakerStart = /(?=(?:对方|我方|本人|我|他|她)(?:说|回复)?[ \t]*[：:])/u
const myTurn = /^(?:我方|本人|我)(?:说|回复)?[ \t]*[：:]/u
const declinedTopic =
  /讨厌|过敏|不感兴趣|没(?:什么|多大)?兴趣|不(?:太|怎么|再|想|能|是很)?(?:喜欢|爱|喝|吃|看|听|去|聊|谈|做|玩|参加)|戒了/u

function otherMaterial(value: string) {
  return value
    .split(speakerStart)
    .filter((turn) => !myTurn.test(turn.trim()))
    .join('\n')
}
function topics(value: string) {
  const clauses = value.split(/[，,。；;！!？?\n]+/u)
  return subjects.filter((subject) => {
    const mentions = clauses.filter((part) => subject.words.test(part))
    return mentions.length > 0 && !mentions.some((part) => declinedTopic.test(part))
  })
}

// Only a first-person, affirmative statement in the other speaker's turn can
// introduce a new interest. A photo or a third person's guess cannot do this.
function statedActivities(line: string) {
  const clauses = line
    .replace(/^(?:对方|她|他)(?:说|回复)?\s*[:：]\s*/u, '')
    .split(/[，,；;。！!？?]/u)
  const activities: string[] = []
  for (const clause of clauses) {
    const match =
      /^(?:我|本人)(?:平时|最近|一直|也|特别|很|正)?(?:喜欢|爱好是|在学|在练|每周练|常去|经常玩|经常去)([^（(]{1,40})$/u.exec(
        clause.trim(),
      )
    if (!match || declinedTopic.test(clause)) continue
    for (const part of match[1].split(/、|以及|还有|和/u)) {
      const name = part.trim()
      if (
        /^[\p{L}\p{N}· -]{2,14}$/u.test(name) &&
        !/我|他|她|你|自己|感觉|的人|人格|性格|MBTI|[EI][NS][FT][JP]|长相|身材|真好|的时候/iu.test(
          name,
        ) &&
        !restricted(name)
      )
        activities.push(name)
    }
  }
  return activities
}
export function observe(
  content: string,
  interests: string,
  state: ReplyState = 'open',
): Observation {
  const lines = redact(content)
    .split(/[\n。！!？?]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const otherLines = otherMaterial(continuedQuestion(redact(content)) || redact(content))
    .split(/[\n。！!？?]+/u)
    .map((s) => s.trim())
    .filter(Boolean)
  const selfReports: Observation['selfReports'] = []
  for (const line of otherLines) {
    if (/^画面记录|你|听说|猜|好像|看起来|也许|可能是|朋友是|网友说|她是|他是/.test(line)) continue
    const own =
      /(?:我(?:的)?\s*(?:MBTI\s*)?(?:是|测(?:出|出来)(?:是)?|自测(?:是)?)|(?:^|对方[：:])\s*(?:我的)?MBTI\s*[：:=是])\s*\b([EI][NS][FT][JP])\b/i.exec(
        line,
      )
    if (own)
      selfReports.push({ label: '自述 MBTI · ' + own[1].toUpperCase(), quote: line.slice(0, 190) })
    else if (
      /(?:我|本人)(?:平时|最近|通常|挺|有点|很|比较)?(?:喜欢|爱好|在学|偏好|更喜欢|慢热|内向|外向)/.test(
        line,
      )
    )
      selfReports.push({ label: '对方怎样描述自己', quote: line.slice(0, 190) })
    if (selfReports.length === 3) break
  }
  const mentionsPersonality = (line: string) =>
    /MBTI|[EI][NS][FT][JP]|性格|人格|慢热|内向|外向/iu.test(line)
  const usable = (line: string) =>
    !mentionsPersonality(line) || selfReports.some((r) => line.startsWith(r.quote))
  const evidence = otherLines.filter(usable)
  const found = topics(evidence.join('\n'))
  const ownTopics = topics(interests)
  const common = found.filter((topic) => ownTopics.includes(topic))
  const quotes = lines
    .filter(usable)
    .sort(
      (a, b) =>
        Number(subjects.some((s) => s.words.test(b))) -
        Number(subjects.some((s) => s.words.test(a))),
    )
  const paceAdvice = boundaryAdvice(content, state)
  const pause = paceAdvice?.pause ?? false
  const leads = pause
    ? []
    : found.slice(0, 4).map((subject) => ({
        topic: subject.name,
        quote: evidence.find((line) => subject.words.test(line))!.slice(0, 200),
        shared: common.includes(subject),
      }))
  const ownClauses = interests.split(/[，,、。；;\n]/u).map((s) => s.trim())
  if (!pause)
    for (const line of evidence) {
      for (const topic of statedActivities(line)) {
        if (
          leads.length >= 4 ||
          leads.some(
            (l) =>
              l.topic === topic || subjects.some((s) => s.name === l.topic && s.words.test(topic)),
          )
        )
          continue
        const affirmed = ownClauses.some((q) => q === topic || statedActivities(q).includes(topic))
        const denied = ownClauses.some((q) => q.includes(topic) && declinedTopic.test(q))
        leads.push({ topic, quote: line.slice(0, 200), shared: affirmed && !denied })
      }
    }
  const fallback = evidence.find((line) => !mentionsPersonality(line) && !declinedTopic.test(line))
  if (!pause && !leads.length && fallback) {
    leads.push({ topic: '从原话问起', quote: fallback.slice(0, 200), shared: false })
  }
  return {
    leads,
    pause,
    ...(pause && paceAdvice ? { pauseReason: paceAdvice.situation } : {}),
    selfReports,
    facts: [...new Set(quotes)]
      .slice(0, 3)
      .map((q) =>
        q.startsWith('画面记录：')
          ? '用户记录的可见细节「' + q.slice(5, 105) + '」'
          : '原文摘录「' + q.slice(0, 100) + (q.length > 100 ? '…' : '') + '」',
      ),
    guesses: paceAdvice
      ? [paceAdvice.next]
      : leads.some((l) => l.topic !== '从原话问起')
        ? leads.slice(0, 2).map((s) => '「' + s.topic + '」或许可以聊，可以先问对方想不想展开。')
        : ['这段文字的线索较少，可以先问对方愿意多聊哪一部分。'],
    unknowns: [
      ...(otherLines.some((l) => !usable(l)) ? ['对方的性格或 MBTI 尚无明确自述。'] : []),
      '对方是否长期喜欢这个话题。',
      '对方是否有继续聊天或见面的意愿。',
    ],
    common: leads
      .filter((l) => l.shared)
      .map((s) => '素材和你填写的兴趣都提到了「' + s.topic + '」。可以先问对方愿不愿意聊。'),
  }
}
export function boundaryAdvice(value: string, state: ReplyState = 'open'): Advice | null {
  const pace = effectivePace(value, state)
  if (pace === 'silent')
    return {
      mode: 'boundary',
      situation: '目前还没有收到新回复。',
      pause: true,
      choices: [],
      next: '先放下对话，等对方自己回复。仅凭等待时间无法判断对方的想法。',
    }
  if (pace === 'noInvite')
    return {
      mode: 'boundary',
      situation: '对方婉拒了这次安排。',
      pause: true,
      choices: [],
      next: '把这次邀约放下。对方若主动提起别的事，再顺着新话题聊。',
    }
  if (pace === 'busy')
    return {
      mode: 'boundary',
      situation: '对方现在不方便继续聊，可以简短收尾。',
      pause: false,
      choices: [
        choice('最简短', '好，你先忙。', '确认收到，给对方时间。'),
        choice('轻松一点', '好呀，回头聊。', '让本轮自然结束。'),
        choice('留出空间', '没事，等方便再聊。', '不用对方约定回复时间。'),
      ],
      next: '也可以直接停在这里，等对方方便时自己回来。',
    }
  const question = pace === 'open' ? continuedQuestion(value) : ''
  if (question && /票|几点|碰头|见面|哪里见|地铁站|哪个门/u.test(question)) {
    const tickets = /票/u.test(question)
    return {
      mode: 'boundary',
      pause: false,
      situation: '对方已换到一个具体问题：“' + question.slice(0, 100) + '”',
      choices: tickets
        ? [
            choice('先核实', '你说的票，我看一下再回你。', '票的情况暂时没有补充，先核实。'),
            choice(
              '接住换题',
              '明白。说到你问的票，我再核对一下。',
              '承接换题，回应对方刚才的问题。',
            ),
            choice('说清下一步', '等我确认好票的情况，再跟你说。', '有结果后再手动发给对方。'),
          ]
        : [
            choice('核对时间', '好，我翻一下之前说的时间，再跟你确认。', '具体几点尚待核对。'),
            choice(
              '核对碰头安排',
              '我再核对一遍碰头的安排，确认好再回你。',
              '避免把未确定的地点说成已经约好。',
            ),
            choice(
              '回应新问题',
              '好，我们对一下后面那次的安排。',
              '把重点放在对方主动提起的那一次。',
            ),
          ],
      next: '只填入双方确实说定的内容。缺少的票务、时间或入口先查证，先前婉拒的话题或活动就留在这里。',
    }
  }
  if (pace !== 'declined') return null
  return {
    mode: 'boundary',
    situation: '当前对话出现了停止联系的信号。',
    pause: true,
    choices: [],
    next: '如果这是对方说的话，就停在这里，给对方空间。如果是引用别的事情，可以重写情境，讲清谁说了什么。',
  }
}
const choice = (label: string, text: string, reason: string): Choice => ({ label, text, reason })
export function demoAdvice(
  scene: Scene,
  content: string,
  interests: string,
  memory: string,
  previous?: PreviousExchange,
): Advice {
  const bounded = boundaryAdvice(content)
  if (bounded) return bounded
  const material = otherMaterial(content)
  const source = topics(material)[0]
  const previousTopic = previous && topics(otherMaterial(previous.source))[0]
  const carryTopic =
    previousTopic && !declinedTopic.test(material) && !/换个?话题|不提这个|说点别的/u.test(material)
      ? previousTopic
      : undefined
  const subject = source ?? carryTopic ?? topics(material + '\n' + otherMaterial(memory))[0]
  const stated = material.split(/[。！？!?\n]+/u).flatMap(statedActivities)[0]
  let choices: Choice[]
  if (scene === '轻松邀约') {
    choices = [
      choice(
        '直接一点',
        subject?.invite ?? '你这周有兴趣找个下午见面聊聊吗？如果想去，我们一起挑个方便的地方。',
        '把邀请讲清楚，也留出选择空间。',
      ),
      choice(
        '先问偏好',
        '要是约个轻松一点的活动，你会更想坐下来聊，还是出门走走？',
        '让双方一起决定活动。',
      ),
      choice(
        '留些余地',
        '跟你聊天挺愉快的。哪天你也有兴致，我们可以线下见个面。',
        '表达自己的感受，把时间留给对方。',
      ),
    ]
  } else if (scene === '温和收尾') {
    choices = [
      choice('简短告别', '我先去忙啦，谢谢你刚才跟我聊这些。', '说明自己的节奏。'),
      choice(
        '记住细节',
        subject
          ? '刚才聊到' + subject.name + '那段挺有意思，我先去忙了，回头聊。'
          : '刚才那段挺有意思，我先去忙了，回头聊。',
        '自然地回应已经聊过的内容。',
      ),
      choice('轻松一点', '我准备歇一会儿，祝你接下来过得愉快。', '不要求对方马上回复。'),
    ]
  } else {
    const shared = source && topics(interests).includes(source)
    const opening =
      source?.opener ??
      (carryTopic && !stated
        ? '原来是这样。刚才说的' + carryTopic.name + '，还有哪个细节让你印象挺深的？'
        : stated
          ? '你提到' + stated + '，最早是怎么开始的？'
          : subject
            ? '如果你愿意聊，我有点好奇你对' + subject.name + '有没有兴趣？'
            : '最近有什么你特别想聊的？')
    const follow =
      source?.follow ??
      (carryTopic && !stated
        ? '我大概明白了。你刚说的这点，我还挺想听你展开讲讲。'
        : stated
          ? '说起' + stated + '，最近有没有哪一次特别有意思？'
          : subject
            ? '刚好想到' + subject.name + '这个话题。你平时会接触吗？'
            : '要不要换个轻松的话题？听你的。')
    choices = [
      choice(
        scene === '初次开场' ? '从细节开场' : '顺着话题',
        opening,
        source ? '从对方已经分享的内容出发，容易接话。' : '先用问题确认对方愿意聊什么。',
      ),
      choice('轻松一点', follow, '只问一个问题，让对方选择讲多少。'),
      choice(
        '分享自己',
        shared
          ? '我也对' + source.name + '感兴趣。你最开始是怎么接触到的？'
          : '这个我还了解得不多，有点好奇你怎么看。',
        shared ? '引用你亲自填写的兴趣。' : '用好奇表达兴趣，保留真实的自己。',
      ),
    ]
  }
  return {
    mode: 'demo',
    pause: false,
    situation: source
      ? '这段内容提到了' + source.name + '；可以从具体细节开始。'
      : carryTopic && !stated
        ? '你选择引用了上一轮聊到的' + carryTopic.name + '，可以顺着对方的新回复往下聊。'
        : '目前提供的线索有限，可以从一个轻松、容易回答的问题开始。',
    choices,
    next:
      scene === '轻松邀约'
        ? '对方明确愿意见面后，再一起确认时间和公共地点。'
        : scene === '温和收尾'
          ? '收尾后给彼此留出时间，等双方都想聊时再接上。'
          : '选一句符合你平时语气的话，改成自己的说法。发出后等对方按自己的节奏回应。',
  }
}
