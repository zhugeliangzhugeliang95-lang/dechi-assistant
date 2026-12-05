export const scenarios = ['初次开场', '接住话题', '轻松邀约', '温和收尾'] as const
export type Scene = (typeof scenarios)[number]
export type Mode = 'demo' | 'live' | 'unavailable'
export interface Status {
  adult: boolean
  mode: Mode
  provider: string | null
  model: string | null
}
export interface Observation {
  facts: string[]
  guesses: string[]
  unknowns: string[]
  common: string[]
  leads: { topic: string; quote: string; shared: boolean }[]
  pause: boolean
  pauseReason?: string
  selfReports: { label: string; quote: string }[]
}
export interface ChatSeed {
  quote: string
  interests: string
  scene: Scene
  statements?: string[]
}
export interface PreviousExchange {
  source: string
  sent: string
}
export interface Choice {
  label: string
  text: string
  reason: string
}
export interface Advice {
  mode: 'demo' | 'live' | 'boundary'
  situation: string
  choices: Choice[]
  next: string
  pause: boolean
}
export interface MemoryItem {
  kind: 'note' | 'quote'
  id: string
  body: string
  expires: number
}
export interface DateNote {
  id: string
  title: string
  moment: string
  place: string
  review: string
  updated: number
}
/** Covers common written identifiers. Names, locations and OCR mistakes still need human review. */
export function redact(text: string): string {
  return text
    .replace(/[０-９Ａ-Ｚａ-ｚ＠．＿＋－]/gu, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xfee0),
    )
    .replace(
      /[A-Z0-9._%+-]{1,64}[ \t]*@[ \t]*[A-Z0-9.-]{1,253}[ \t]*\.[ \t]*[A-Z]{2,63}/giu,
      '〔邮箱〕',
    )
    .replace(/(?:https?:\/\/|www\.)[^\s，。；、！？<>）)}]+/giu, '〔链接〕')
    .replace(/(^|[^\d])\d{6}(?:19|20)\d{9}[\dX](?!\d)/giu, '$1〔证件号〕')
    .replace(/(^|[^\d])(?:(?:\+|00)?86[ .-]*)?1[ .-]*[3-9](?:[ .-]*\d){9}(?!\d)/gu, '$1〔电话〕')
    .replace(/(^|[^\d])(?:0\d{2,3}[ -]?\d{7,8}|\+\d{1,3}(?:[ ()-]*\d){7,12})(?!\d)/gu, '$1〔电话〕')
    .replace(
      /((?:微信号?|微\s*信\s*(?:号|ID)|WeChat(?:\s*ID)?|VX|V信|QQ(?:号)?|抖音号|小红书号|帐号|账号|手机号|电话|手机|邮箱)\s*[:：=]?\s*)[A-Z0-9][A-Z0-9._+-]{3,}/giu,
      '$1〔标识〕',
    )
    .replace(/\bwxid_[A-Z0-9_-]+\b/giu, '〔帐号〕')
    .replace(/(^|[^\w@])@[\p{L}\p{N}_-]+/gu, '$1〔帐号〕')
    .trim()
}
