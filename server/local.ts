import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { getRequestListener } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { app } from './app.ts'
import { openStore } from './sqlite.ts'
import { prune } from './storage.ts'
import { pageHeaders } from './headers.ts'

const dev = process.argv.includes('--dev')
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
if (!dev && !existsSync('dist/client/index.html')) throw Error('请先运行 npm run build')
const localModel = process.argv.includes('--ollama')
const host = localModel ? '127.0.0.1' : process.env.HOST || '127.0.0.1'
const port = Number(localModel ? process.env.OLLAMA_PORT || 4319 : process.env.PORT || 4317)
const provider = localModel
  ? {
      AI_BASE_URL: 'http://127.0.0.1:11434/v1',
      AI_MODEL: process.env.OLLAMA_MODEL || 'deepseek-r1:14b',
      AI_API_KEY: 'ollama',
      AI_PROVIDER: 'ollama',
      AI_TIMEOUT_MS: process.env.OLLAMA_TIMEOUT_MS || '150000',
    }
  : {
      AI_BASE_URL: process.env.AI_BASE_URL,
      AI_MODEL: process.env.AI_MODEL,
      AI_API_KEY: process.env.AI_API_KEY,
      AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
      AI_PROVIDER: process.env.AI_PROVIDER,
    }
if (localModel) {
  let available = false
  try {
    const res = await fetch('http://127.0.0.1:11434/api/tags', {
      signal: AbortSignal.timeout(3500),
    })
    const list = (await res.json()) as { models: { name: string }[] }
    available = res.ok && list.models.some((m) => m.name === provider.AI_MODEL)
  } catch {}
  if (!available)
    throw Error(
      '请先打开 Ollama 并安装指定的本机模型 ' + provider.AI_MODEL + '，或用 npm start 打开演示版。',
    )
}
const { store, close } = openStore(
  localModel
    ? process.env.OLLAMA_DATABASE_PATH || './data/dechi-local-model.sqlite'
    : process.env.DATABASE_PATH || './data/dechi.sqlite',
)
await prune(store)
const cleanup = setInterval(() => {
  void prune(store).catch(() => console.error('未能清理到期记录。'))
}, 3_600_000)
cleanup.unref()
const serverApp = new Hono()
serverApp.all('/api/*', (c) =>
  app.fetch(c.req.raw, {
    db: store,
    cookieName: localModel ? 'dc_model_session' : 'dc_session',
    ...provider,
    APP_ORIGIN:
      !localModel && process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : undefined,
  }),
)
serverApp.use('*', async (c, next) => {
  for (const [k, v] of Object.entries(pageHeaders)) c.header(k, v)
  await next()
})
serverApp.use('*', serveStatic({ root: './dist/client' }))
const serve = getRequestListener((request) => serverApp.fetch(request))
const server = createServer()
const vite = dev
  ? await (
      await import('vite')
    ).createServer({ server: { middlewareMode: true, ws: { server } }, appType: 'spa' })
  : null
server.on('request', (req, res) => {
  if (vite && !req.url?.startsWith('/api/')) vite.middlewares(req, res)
  else void serve(req, res)
})
server.listen(port, host, () => {
  const address = server.address()
  if (address && typeof address === 'object')
    console.log('得吃助手  http://' + (localModel ? 'localhost' : host) + ':' + address.port + '/')
})
async function stop() {
  clearInterval(cleanup)
  await vite?.close()
  server.close(() => {
    close()
    process.exit(0)
  })
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
