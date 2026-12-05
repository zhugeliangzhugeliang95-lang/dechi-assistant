import type { ProfileSignals } from '../shared/learning'
import { normalizedCaption, textSignals } from '../shared/studioGuide'
import { createStore, del, update, promisifyRequest } from 'idb-keyval'
import { api } from './ui'

const drafts = createStore('dechi-personal-studio', 'profiles')
const activeKey = 'active'
export const profileStorageKey = 'dechi.own-profile.v1'
export const themes = { clay: '暖陶', pine: '松绿', blue: '雾蓝' } as const
export type ProfileTheme = keyof typeof themes
export const photoRoles = [
  '清晰正脸',
  '全身穿搭',
  '正在做的事',
  '生活场景',
  '做过的作品',
  '有意思的细节',
]
export const occasions = ['城市日常', '周末散步', '约咖啡', '看展或演出']
export const energies = ['简单利落', '自然松弛', '有一点个性']
export interface Moment {
  id: string
  kind: string
  body: string
  pictures: (number | string)[]
}
export interface OwnProfile {
  name: string
  bio: string
  interests: string
  intention: string
  occasion: string
  style: string
  hairTime: string
  wardrobePhotos: string[]
  wardrobe: string[]
  cover: number
  moments: Moment[]
  composing?: Moment
  theme: ProfileTheme
  portraitStamp?: string
  photos: string[]
}
export interface DeviceScope {
  key: string
  expires: number
}
interface SavedDraft {
  key: string
  expires: number
  revision: string
  profile: OwnProfile
}
export function blankProfile(): OwnProfile {
  return {
    name: '',
    bio: '',
    interests: '',
    intention: '',
    occasion: occasions[0],
    style: energies[0],
    hairTime: '5 分钟',
    wardrobe: ['', '', ''],
    wardrobePhotos: ['', '', ''],
    cover: 0,
    moments: [],
    theme: 'clay',
    photos: photoRoles.map(() => ''),
  }
}
export async function photoStamp(data: string) {
  if (!data) return ''
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('')
}
export function interestList(text: string) {
  return text
    .split(/[，,、；;\n]+/u)
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 6)
}
export function profileStep(slug?: string) {
  return Math.max(0, ['photos', 'bio', 'style', 'moments', 'preview'].indexOf(slug || 'photos'))
}
export async function studioReadiness(p: OwnProfile) {
  const profile: ProfileSignals = {
    portrait: !!p.photos[0],
    activityPhoto: !!p.photos[2],
    hasName: !!p.name.trim(),
    hasBio: !!p.bio.trim(),
    hasInterest: !!interestList(p.interests).length,
    hasConversationHook: !!p.intention.trim(),
    outfitPieces: p.wardrobe.filter((v, i) => v.trim() || p.wardrobePhotos[i]).length,
    moments: p.moments.length,
  }
  const captions = p.moments.map((m) => normalizedCaption(m.body)).filter(Boolean)
  const coaching = {
    ...textSignals(p.bio, p.intention, p.interests),
    portraitChecked: !!p.portraitStamp && p.portraitStamp === (await photoStamp(p.photos[0])),
    duplicatePost: new Set(captions).size !== captions.length,
    unfinishedPost: !!(p.composing?.body.trim() || p.composing?.pictures.length),
  }
  return { profile, coaching }
}
export function momentPhotos(p: OwnProfile, m: Moment) {
  return m.pictures
    .map((picture) => (typeof picture === 'number' ? p.photos[picture] : picture))
    .filter(Boolean)
}
// Older drafts stored album references and extra photos in separate arrays.
function readMoment(value: unknown): Moment {
  const m = value as Record<string, unknown> | null
  const pictures =
    m?.pictures ??
    (Array.isArray(m?.images) && (m.attachments === undefined || Array.isArray(m.attachments))
      ? [...m.images, ...(m.attachments ?? [])]
      : null)
  if (
    !m ||
    typeof m.id !== 'string' ||
    typeof m.kind !== 'string' ||
    typeof m.body !== 'string' ||
    !Array.isArray(pictures) ||
    pictures.length > 9 ||
    !pictures.every(
      (picture) =>
        (Number.isInteger(picture) && picture >= 0 && picture < photoRoles.length) ||
        (typeof picture === 'string' && picture.startsWith('data:image/jpeg;base64,')),
    )
  ) {
    throw Error('无法读取这条朋友圈草稿。')
  }
  return { id: m.id, kind: m.kind, body: m.body, pictures }
}
function checkRecord(v: SavedDraft | null | undefined): SavedDraft | null {
  if (!v || !Number.isFinite(v.expires) || v.expires <= Date.now()) return null
  const p = v.profile
  if (
    !p ||
    typeof v.revision !== 'string' ||
    typeof v.key !== 'string' ||
    !Object.hasOwn(themes, p.theme) ||
    !Array.isArray(p.photos) ||
    p.photos.length !== photoRoles.length ||
    !p.photos.every(
      (x) => typeof x === 'string' && (!x || x.startsWith('data:image/jpeg;base64,')),
    ) ||
    ![p.name, p.bio, p.interests, p.intention, p.occasion, p.style, p.hairTime].every(
      (x) => typeof x === 'string',
    ) ||
    !Array.isArray(p.wardrobePhotos) ||
    p.wardrobePhotos.length !== 3 ||
    !p.wardrobePhotos.every(
      (x) => typeof x === 'string' && (!x || x.startsWith('data:image/jpeg;base64,')),
    ) ||
    !Array.isArray(p.wardrobe) ||
    p.wardrobe.length !== 3 ||
    !p.wardrobe.every((x) => typeof x === 'string') ||
    !Number.isInteger(p.cover) ||
    p.cover < 0 ||
    p.cover >= p.photos.length ||
    !Array.isArray(p.moments) ||
    p.moments.length > 12
  ) {
    throw Error('这台浏览器里的主页草稿无法读取。可以在隐私与设置中清除工作区。')
  }
  return {
    ...v,
    profile: {
      ...p,
      moments: p.moments.map(readMoment),
      composing: p.composing ? readMoment(p.composing) : undefined,
    },
  }
}
function legacyDraft() {
  const raw = localStorage.getItem(profileStorageKey)
  if (!raw) return null
  const current = checkRecord(JSON.parse(raw))
  if (!current) localStorage.removeItem(profileStorageKey)
  return current
}
async function currentRecord() {
  return drafts('readwrite', async (store) => {
    const raw = await promisifyRequest<SavedDraft | undefined>(store.get(activeKey))
    const current = checkRecord(raw)
    if (raw && !current) {
      store.delete(activeKey)
      await promisifyRequest(store.transaction)
    }
    return current
  })
}
export async function loadProfile(signal?: AbortSignal) {
  const scope = await api<DeviceScope>('profile-key', 'GET', undefined, signal)
  const record = (await currentRecord()) ?? legacyDraft()
  return { scope, record: record?.key === scope.key ? record : null }
}
export async function storeProfile(
  scope: DeviceScope,
  profile: OwnProfile,
  revision: string | null,
) {
  if (scope.expires <= Date.now()) throw Error('工作区已到期，请重新进入后保存。')
  const legacy = legacyDraft()
  const fresh = crypto.randomUUID()
  try {
    await update<SavedDraft>(
      activeKey,
      (previous) => {
        const current = checkRecord(previous) ?? legacy
        if ((current?.key === scope.key ? current.revision : null) !== revision)
          throw Error('另一个标签页更改了这份主页。可先导出当前素材，再刷新查看。')
        return { ...scope, profile, revision: fresh }
      },
      drafts,
    )
  } catch (error) {
    if (error instanceof DOMException)
      throw Error('浏览器未能保存照片。可以先导出素材包，释放设备空间后重试。')
    throw error
  }
  if (legacy) localStorage.removeItem(profileStorageKey)
  return fresh
}
export async function clearDeviceProfile() {
  localStorage.removeItem(profileStorageKey)
  await del(activeKey, drafts)
  releaseDraft()
}
export async function clearExpiredProfile() {
  try {
    legacyDraft()
    await currentRecord()
  } catch {
    /* The editor reports unreadable or disabled storage. */
  }
}
let workingDraft: { key: string; revision: string | null; profile: OwnProfile } | null = null
export function holdDraft(key: string, revision: string | null, profile: OwnProfile) {
  workingDraft = { key, revision, profile }
}
export function resumeDraft(key: string) {
  return workingDraft?.key === key ? workingDraft : null
}
export function releaseDraft() {
  workingDraft = null
}
