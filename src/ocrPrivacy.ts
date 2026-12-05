export { redact as redactedText } from '../shared/domain'
export const MAX_CONTEXT_LENGTH = 1600

function jpegDimensions(bytes: Uint8Array): [number, number] {
  let offset = 2
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset++
    const marker = bytes[offset++]
    if (marker === 0xd9 || marker === 0xda) break
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    const length = bytes[offset] * 256 + bytes[offset + 1]
    if (length < 2 || offset + length > bytes.length) break
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
      return [
        bytes[offset + 5] * 256 + bytes[offset + 6],
        bytes[offset + 3] * 256 + bytes[offset + 4],
      ]
    }
    offset += length
  }
  throw new Error('无法读取 JPEG 尺寸。可以重新截图或粘贴文字。')
}

/** Inspect the header before a browser or the WASM decoder allocates pixels. */
export async function checkedImage(
  file: File,
  kind: 'photo' | 'screenshot' = 'screenshot',
): Promise<ArrayBuffer> {
  const maxMB = kind === 'photo' ? 16 : 8
  const maxMP = kind === 'photo' ? 25 : 12
  if (!file.size || file.size > maxMB * 1024 * 1024)
    throw new Error('请选择不超过 ' + maxMB + ' MB 的单张图片。')
  if (!['image/jpeg', 'image/png'].includes(file.type))
    throw new Error('支持 PNG、JPEG 图片。其他格式可以先在相册中导出为 JPEG。')
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let size: [number, number]
  const png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]
  if (
    file.type === 'image/png' &&
    bytes.length >= 33 &&
    png.every((value, index) => bytes[index] === value)
  ) {
    const header = new DataView(buffer)
    size = [header.getUint32(16), header.getUint32(20)]
  } else if (file.type === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8) {
    size = jpegDimensions(bytes)
  } else {
    throw new Error('图片内容与格式不符。请重新截取 PNG 或 JPEG 图片。')
  }
  const [width, height] = size
  if (!width || !height || width > 8192 || height > 8192 || width * height > maxMP * 1_000_000) {
    throw new Error(
      '图片尺寸过大或无效。请裁切或缩小图片，长边不超过 8192 像素、总计不超过 ' +
        maxMP * 100 +
        ' 万像素。',
    )
  }
  return buffer
}
