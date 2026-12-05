import type { OwnProfile } from './ownProfile'
import { interestList, photoRoles, momentPhotos } from './ownProfile'
import type { ViewMode } from './ProfilePreview'

export async function exportProfile(profile: OwnProfile, mode: ViewMode) {
  const width = 840,
    pad = 48,
    inner = width - pad * 2,
    texts: { y: number; line: string; font: string; color: string }[] = []
  const pictures: { src: string; x: number; y: number; w: number; h: number }[] = []
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('当前浏览器未能导出图片。')
  let y = 54
  function write(value: string, size: number, weight: number, color: string) {
    if (!value.trim()) return
    const font = weight + ' ' + size + 'px -apple-system, "PingFang SC", sans-serif'
    ctx!.font = font
    for (const par of value.split('\n')) {
      let line = ''
      for (const ch of par) {
        if (ctx!.measureText(line + ch).width > inner && line) {
          texts.push({ y, line, font, color })
          y += size * 1.46
          line = ''
        }
        line += ch
      }
      texts.push({ y, line, font, color })
      y += size * 1.46
    }
    y += 8
  }
  function thumbnails(actual: string[]) {
    if (!actual.length) return
    const side = (inner - 16) / 3
    actual.forEach((n, i) =>
      pictures.push({
        src: n,
        x: pad + (i % 3) * (side + 8),
        y: y + Math.floor(i / 3) * (side + 8),
        w: side,
        h: side,
      }),
    )
    y += Math.ceil(actual.length / 3) * (side + 8) + 18
  }
  const cover = profile.photos[profile.cover] || profile.photos.find(Boolean)
  if (cover) {
    pictures.push({ src: cover, x: 0, y: 0, w: width, h: 310 })
    y = 370
  }
  write(profile.name || '我的主页', 45, 650, '#202520')
  write(profile.bio, 25, 400, '#353c36')
  if (mode === '社交主页') {
    write(interestList(profile.interests).join('  /  '), 20, 500, '#435b44')
    write(profile.intention, 23, 400, '#394239')
    thumbnails(profile.photos.filter(Boolean))
  } else {
    for (const m of profile.moments) {
      y += 20
      write(m.kind, 18, 600, '#536848')
      write(m.body, 24, 400, '#243126')
      thumbnails(momentPhotos(profile, m))
    }
  }
  canvas.width = width
  canvas.height = Math.ceil(y + pad)
  ctx.fillStyle = '#f3f0e7'
  ctx.fillRect(0, 0, width, canvas.height)
  const assets = new Map<string, HTMLImageElement>()
  await Promise.all(
    [...new Set(pictures.map((p) => p.src))].map(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      assets.set(src, img)
    }),
  )
  for (const p of pictures) {
    const img = assets.get(p.src)!,
      scale = Math.max(p.w / img.width, p.h / img.height),
      w = p.w / scale,
      h = p.h / scale
    ctx.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, p.x, p.y, p.w, p.h)
  }
  for (const t of texts) {
    ctx.font = t.font
    ctx.fillStyle = t.color
    ctx.textBaseline = 'top'
    ctx.fillText(t.line, pad, t.y)
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('生成图片失败，请再试。'))), 'image/png'),
  )
  downloadFile(blob, mode === '朋友圈' ? '我的朋友圈编排.png' : '我的社交主页.png')
}
export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function imageBytes(dataURL: string) {
  return Uint8Array.from(atob(dataURL.slice(dataURL.indexOf(',') + 1)), (ch) => ch.charCodeAt(0))
}
export async function exportMaterials(p: OwnProfile) {
  const { zipSync, strToU8 } = await import('fflate')
  const files: Record<string, Uint8Array> = {}
  const addText = (name: string, value: string) => {
    if (value.trim()) files[name] = strToU8(value.trim() + '\n')
  }
  addText('个人主页/昵称.txt', p.name)
  addText('个人主页/简介.txt', p.bio)
  addText('个人主页/兴趣.txt', p.interests)
  addText('个人主页/可以聊什么.txt', p.intention)
  p.photos.forEach((src, i) => {
    if (src)
      files['个人主页/' + String(i + 1).padStart(2, '0') + '-' + photoRoles[i] + '.jpg'] =
        imageBytes(src)
  })
  const cover = p.photos[p.cover] || p.photos.find(Boolean)
  if (cover) files['个人主页/封面.jpg'] = imageBytes(cover)
  p.moments.forEach((post, i) => {
    const dir = '朋友圈/' + String(i + 1).padStart(2, '0') + '/'
    addText(dir + '配文.txt', post.body)
    momentPhotos(p, post).forEach((src, j) => {
      files[dir + '配图-' + (j + 1) + '.jpg'] = imageBytes(src)
    })
  })
  if (p.wardrobe.some(Boolean))
    addText('穿搭/搭配.txt', [p.occasion, p.style, ...p.wardrobe].filter(Boolean).join('\n'))
  p.wardrobePhotos.forEach((src, i) => {
    if (src) files['穿搭/' + ['上衣', '下装', '鞋或配饰'][i] + '.jpg'] = imageBytes(src)
  })
  if (!Object.keys(files).length) throw Error('请先加入照片、简介或一条动态。')
  const zip = zipSync(files, { level: 0 })
  downloadFile(
    new Blob([new Uint8Array(zip).buffer], { type: 'application/zip' }),
    '我的主页与朋友圈素材.zip',
  )
}
