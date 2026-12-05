import { checkedImage } from './ocrPrivacy'

export async function decodePhoto(file: File, maxSide = 1440) {
  const bytes = await checkedImage(file, 'photo')
  const url = URL.createObjectURL(new Blob([bytes], { type: file.type }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas'),
      scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const g = canvas.getContext('2d')
    if (!g) throw Error('浏览器未能打开照片。')
    g.fillStyle = 'white'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(img, 0, 0, canvas.width, canvas.height)
    return smallPhoto(canvas, maxSide)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function smallPhoto(original: HTMLCanvasElement, maxSide = 1440) {
  const target = document.createElement('canvas')
  const ctx = target.getContext('2d')
  if (!ctx) throw Error('浏览器未能生成照片。')
  let edge = Math.min(maxSide, Math.max(original.width, original.height))
  // Keep even a full six-photo album within typical device storage quotas.
  for (;;) {
    const scale = edge / Math.max(original.width, original.height)
    target.width = Math.max(1, Math.round(original.width * scale))
    target.height = Math.max(1, Math.round(original.height * scale))
    ctx.drawImage(original, 0, 0, target.width, target.height)
    let jpeg = target.toDataURL('image/jpeg', 0.86)
    if (jpeg.length <= 435000) return jpeg
    jpeg = target.toDataURL('image/jpeg', 0.76)
    if (jpeg.length <= 435000 || edge <= 640) return jpeg
    edge = Math.max(640, Math.round(edge * 0.82))
  }
}
