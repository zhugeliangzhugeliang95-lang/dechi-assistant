import { readFile, writeFile } from 'node:fs/promises'
const runtime = [
  'react',
  'react-dom',
  'cropperjs',
  'fflate',
  'idb-keyval',
  'scheduler',
  'lucide-react',
  'hono',
  '@hono/node-server',
]
const sections = [
  '得吃助手 · 第三方声明\n\n下列声明来自本项目锁定的 npm 包。OCR 引擎、图像库与权重的完整声明另见 /ocr/license/。\nThe JPEG decoder used by OCR is based in part on the work of the Independent JPEG Group.',
]
for (const name of runtime) {
  const dir = 'node_modules/' + name
  const meta = JSON.parse(await readFile(dir + '/package.json', 'utf8'))
  const license = await readFile(dir + (name === 'idb-keyval' ? '/LICENCE' : '/LICENSE'), 'utf8')
  sections.push(name + ' ' + meta.version + '\n\n' + license.trim())
}
await writeFile(
  'public/third-party-notices.txt',
  sections.join('\n\n——————————————————————————————\n\n') + '\n',
)
