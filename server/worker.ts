import { app } from './app.ts'
import { cloudStore } from './storage.ts'
import type { SqlBinding } from './storage.ts'
import type { ProviderConfig } from './provider.ts'
import { pageHeaders } from './headers.ts'

interface WorkerEnv extends ProviderConfig {
  DB: SqlBinding
  ASSETS: { fetch(request: Request): Promise<Response> }
}
export default {
  async fetch(request: Request, env: WorkerEnv) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      const identity = request.headers.get('oai-authenticated-user-id')
      if (!identity)
        return Response.json(
          { error: '请从已登录的私有站点打开。' },
          { status: 401, headers: { 'Cache-Control': 'no-store' } },
        )
      return app.fetch(request, { ...env, db: cloudStore(env.DB), identity })
    }
    const asset = await env.ASSETS.fetch(request)
    const result = new Response(asset.body, asset)
    for (const [k, v] of Object.entries(pageHeaders)) result.headers.set(k, v)
    return result
  },
}
