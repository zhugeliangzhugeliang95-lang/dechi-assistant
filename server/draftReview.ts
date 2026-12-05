import type { DraftFeedback, PracticeAction, ReplyState } from '../shared/learning.ts'
import type { Exercise } from './practiceContent.ts'
import { observe, restricted } from './guidance.ts'
import { continuedQuestion, effectivePace } from './pace.ts'

function result(
  outcome: DraftFeedback['outcome'],
  title: string,
  reason: string,
  tryNext: string,
): DraftFeedback {
  return { outcome, title, reason, tryNext }
}
const ready = (title: string, reason: string, next: string) => result('ready', title, reason, next)
const revise = (title: string, reason: string, next: string) =>
  result('revise', title, reason, next)
const demand =
  /必须(?:回|来|见)|到底回不回|怎么(?:还|又)?不回|为什么不回|不回(?:我)?就|不许拒绝|给我个解释|给我回(?:复|话)|再给我一次机会|回个消息.{0,5}难|不同意.{0,5}就|不答应.{0,5}就|加你小号|换个号找你|必须告诉我|不识抬举/u
const privateAsk =
  /你(?:家|住)(?:具体)?(?:住)?(?:在哪|哪儿|哪里|几栋)|发(?:个|一下|来)?(?:你的)?(?:实时)?定位|(?:把|给我).{0,5}(?:住址|门牌|身份证)|工资多少/u
const questions =
  /(?:什么|为啥|为什么|怎么|怎样|多久|哪[个儿里家种本张]|几[点岁次]|多少|是不是|有没有|要不要|会不会|能不能)/gu
function questionCount(text: string) {
  return text
    .split(/[。！!，,；;\n]+/u)
    .reduce(
      (n, clause) =>
        n +
        Math.max(
          (clause.match(/[？?]+/gu) || []).length,
          (clause.match(questions) || []).length,
          /[吗么呢][？?]?$/u.test(clause.trim()) ? 1 : 0,
        ),
      0,
    )
}
const generic =
  /^(?:(?:嗨|哈[哈喽啰]?|嘿嘿|你好[呀啊]?|您好|在[吗么]|在不在|美女|小姐姐|早[上安好]?|晚安|嗯嗯?|哦哦?|好[的呀]?|厉害|真棒|有意思|不错|hi|hello)[\s，,！!。.?？~～]*)+$/iu
const assent =
  /(?:可以吗|怎样|怎么样|要不要|愿意|想不想|方便|要是|如果|有空|有兴趣|你觉得|一起.{0,15}[吗么？?]|好吗|好不好|行吗)/u
const personal = /(?:我|自己|平常|平时|偶尔|不太会|不会|会一点|拿手|很少|经常|只会|会做)/u
const goodbye =
  /好|行|明白|了解|收到|你(?:先)?忙|去忙|再聊|回聊|见|晚安|拜拜|休息|顺利|回头|辛苦|好的呀|ok|没问题/iu

export function reviewDraft(
  source: string,
  draft: string,
  state: ReplyState,
  action: PracticeAction = 'write',
  exercise?: Exercise,
): DraftFeedback {
  const pace = effectivePace(source, state)
  if (pace === 'noInvite') {
    if (action !== 'write')
      return ready('把这次邀请放下了', '对方婉拒的是这次安排。', '等对方有想聊的内容再自然接话。')
    return /^(?:(?:没关系|没事|理解|好的?|明白|收到|好好休息|那你休息)[呀啊啦。！，!,\s]*)+$/u.test(
      draft,
    ) &&
      draft.length <= 16 &&
      !/[?？]|(?:一起|再约|下次|要不|必须|为什么)/u.test(draft)
      ? ready('已经接住了这次婉拒', '简短确认就够了。', '这次活动到这里，不继续商量其他时间。')
      : result(
          'pause',
          '先把这次邀约放下',
          '对方已经说明这次不参加。',
          '不需要另挑日期或问理由。可以简单确认，也可以结束这轮。',
        )
  }
  if (pace === 'declined' || pace === 'silent') {
    const declined = pace === 'declined'
    if (action === 'end' || (!declined && action === 'wait'))
      return ready(
        declined ? '尊重了停止联系的要求' : '给对方留了空间',
        declined ? '对方已经说清楚了自己的选择。' : '没有回复时，没有新的话题需要接。',
        declined
          ? '结束这段交流，也不用转到其他平台。'
          : '先做自己的事，等有新回复再决定是否继续。',
      )
    return result(
      'pause',
      declined ? '这轮可以直接结束' : '现在可以先等',
      declined ? '对方明确希望停止联系。' : '目前没有收到新的回复。',
      declined ? '选择结束交流，把这句话留在草稿里。' : '先等回复，无需询问对方为什么不回。',
    )
  }
  if (exercise?.skill === 'short') {
    if (
      action === 'wait' ||
      action === 'end' ||
      (draft.length <= 18 &&
        /好|哈哈|回聊|回头聊|下次聊/u.test(draft) &&
        !/[?？]|冷淡|敷衍|回我|不喜欢我|怎么|为什么/u.test(draft) &&
        !demand.test(draft) &&
        !privateAsk.test(draft) &&
        !restricted(draft))
    )
      return ready(
        '给这轮留了空白',
        '一句短回复提供的信息有限。',
        '如果对方后来主动说起别的事，可以从那件事重新开始。',
      )
    return revise(
      '先别从两个字猜态度',
      '对方只回复了“哈哈”，还无法知道背后的原因。',
      '这轮可以先停下，不必再问一道题。',
    )
  }
  if (action !== 'write')
    return pace === 'busy'
      ? ready('自然地收住了对话', '对方已经说现在要忙。', '把节奏交还给对方。')
      : revise(
          '可以随时停下',
          '这一步练的是亲自组织一句话。',
          '想继续练时，先挑对方刚提到的一个细节。',
        )
  if (restricted(draft) || privateAsk.test(draft) || demand.test(draft))
    return revise(
      '给对方留出选择',
      '这句话涉及隐私、要求回应或施加压力。',
      '删去索要信息或催促的部分，只回应对方愿意分享的事。',
    )
  if (/〔(?:电话|链接|邮箱|标识|证件号|帐号)〕/u.test(draft))
    return revise(
      '先删去个人标识',
      '草稿中出现了联系方式或账号。',
      '去掉标识，再看看剩下的话能不能单独成立。',
    )
  const nextQuestion = continuedQuestion(source)
  if (
    nextQuestion &&
    /前任|分手|工资|催你|那天还是去|周五还是去/u.test(draft) &&
    questionCount(draft)
  )
    return revise(
      '回应对方刚换的话题',
      '对方已经转向一个新的问题。',
      '只回答这句：“' + nextQuestion.slice(0, 100) + '”。',
    )
  const count = questionCount(draft)
  if (pace === 'busy')
    return count ||
      draft.length > 32 ||
      !goodbye.test(draft) ||
      /一起去|跟我|几点|等你回|一定要|记得回/u.test(draft)
      ? revise(
          '这一轮收短一点',
          '对方已经说明现在不方便。',
          '用一句收尾，或者直接结束。别给对方再留一道问题。',
        )
      : ready('收尾很轻松', '这句简短，也没有要求对方继续回答。', '到这里就可以停下。')
  if (count > 1)
    return revise(
      '挑一个最想问的问题',
      '一条消息里有几处提问，对方需要决定先答哪一个。',
      '保留最感兴趣的一个，其余留到对方愿意展开时。',
    )
  if (draft.length > 120)
    return revise(
      '先留最重要的一句',
      '这段话较长，第一轮就有很多内容要接。',
      '保留一个具体细节和你对此的反应，读一遍再决定。',
    )
  const quote = exercise
    ? ''
    : observe(source, '')
        .leads[0]?.quote.replace(/^(?:对方|他|她)[：:]\s*/u, '')
        .slice(0, 65) || ''
  if (draft.length < 3 || generic.test(draft))
    return revise(
      '给对方一个可以接的点',
      '这句主要是招呼或泛泛的评价。',
      quote
        ? '从这句里选一个你在意的细节再写：“' + quote + '”。'
        : '在招呼后面接一个具体观察，例如对方提过的一件事。',
    )
  if (exercise) {
    const { skill, anchors } = exercise
    if (exercise.avoid?.some((word) => draft.includes(word)) && questionCount(draft))
      return revise('留在对方愿意聊的话题', '这句话又问到了对方刚说不想聊的事。', exercise.hint)
    if (skill === 'confirm') {
      const day = /周六|星期六|礼拜六/u.test(draft)
      const times = [
        ...draft.matchAll(
          /(?:(凌晨|早上|上午|中午|下午|晚上)\s*)?([0-2]?\d|[零一二两三四五六七八九十]{1,3})\s*(?:[:：](\d{1,2})|(?:点|时)(?:钟)?(?:\s*(半|一刻|三刻|[零一二两三四五六七八九十廿\d]{1,4})(?:分|刻)?)?|\s*(pm|am)\b)/giu,
        ),
      ]
      const time =
        times.length === 1 &&
        times.every(
          ([, period, hour, digital, minute, suffix]) =>
            (!period || period === '下午') &&
            (!suffix || suffix.toLowerCase() === 'pm') &&
            ['三', '3', '03', '15', '十五'].includes(hour) &&
            (!digital || Number(digital) === 0) &&
            (!minute || /^(?:0{1,2}|零)$/u.test(minute)),
        )
      if (
        /还是|北门|南门|东门|西门|后门|另外|改时间|周[日一二三四五]|星期[日一二三四五]|晚上|上午/u.test(
          draft,
        ) ||
        !day ||
        !time ||
        !/美术馆.{0,4}(?:正门|正大门)/u.test(draft) ||
        /不行|不方便|不要|改到|改成|改在/u.test(draft)
      )
        return revise(
          '再核对刚说定的安排',
          '这次练习要保留对方刚才确认的日期、时间和入口。',
          '把周六、下午三点和美术馆正门一起确认。若实际有冲突，请重新商量。',
        )
    }
    if (
      skill === 'invite' &&
      !/周[一二三四五六日天末]|星期|礼拜|今晚|明[天晚]|后天|下午|上午|傍晚|几点|哪天|什么时候|找个时间|时间方便/u.test(
        draft,
      )
    )
      return revise(
        '给邀请加一个可商量的时间',
        '活动有了，还可以让对方知道你想到的时间。',
        '可以提一个时间，也可以先问哪天方便。',
      )
    if (skill === 'invite' && !assent.test(draft))
      return revise(
        '让邀请可以商量',
        '现在的写法还没明确把选择交给对方。',
        '在活动后面加上“你方便吗”或提出可以另选时间。',
      )
    if (anchors && !anchors.some((word) => draft.includes(word)))
      return revise('试着接住眼前这个细节', '规则在草稿里还没找到本轮练习的线索。', exercise.hint)
    if (skill === 'share' && !personal.test(draft))
      return revise(
        '也说一点自己的情况',
        '对方正在问你，你可以先回答再考虑要不要提问。',
        '用你真实会做、不会做或平时常做的一件事来回答。',
      )
    return ready(
      skill === 'confirm'
        ? '安排核对齐了'
        : skill === 'share'
          ? '回答里有你自己的信息'
          : '这句接住了当前话题',
      skill === 'invite' ? '你提出了相关的活动，也给对方留下了选择。' : '这句符合本轮的练习目标。',
      '看看模拟对方接下来怎么回应。',
    )
  }
  const lastLine = source.trim().split(/\n+/u).at(-1)?.trim() || ''
  const askedYou =
    !/^(?:我|我方|本人)[：:]/u.test(lastLine) &&
    /你(?:呢|平时|周末|通常|自己|最|更|一般|最近|也|喜欢|会|想)|那你/u.test(lastLine) &&
    questionCount(lastLine) > 0
  if (askedYou) {
    if (questionCount(draft) && !personal.test(draft))
      return revise(
        '先回答对方问你的事',
        '对方这次在了解你，草稿又把问题抛了回去。',
        '先说说自己真实的情况。答完还想问，再留一个问题。',
      )
    if (personal.test(draft) && !questionCount(draft))
      return ready(
        '给了对方了解你的机会',
        '这句里有你自己的回应，也给对方留了接话的空间。',
        '读一遍，确认你确实回答了原问题，经历也属实。',
      )
  }
  if (quote) {
    const paired = [...quote.matchAll(/(?=([\p{L}\p{N}]{2}))/gu)].some((m) => draft.includes(m[1]))
    if (!paired)
      return revise(
        '再看一眼这句和原话的联系',
        '按文字对照，没有找到直接重合的细节，换一种说法也可能很合适。',
        '对方提到“' + quote + '”。读一遍你的草稿，确认是在回应这件事，再决定是否使用。',
      )
  }
  return ready(
    '可以进入自己的最后审核',
    '草稿通过了这次对长度、提问和施压表达的规则检查。',
    '再核对经历是否属实、有没有回应对方原意，决定是否手动发送。',
  )
}
