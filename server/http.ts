import { HTTPException } from 'hono/http-exception'
import type { Context } from 'hono'
import type { ProviderConfig } from './provider.ts'
import type { Store } from './storage.ts'

interface Session {
  id: string
  expires: number
}
export interface Bindings extends ProviderConfig {
  cookieName?: string
  db: Store
  identity?: string
  APP_ORIGIN?: string
  providerFetch?: typeof fetch
}
export type Runtime = { Bindings: Bindings; Variables: { session?: Session } }
export type C = Context<Runtime>
export const fail = (
  code: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 502 | 503,
  message: string,
): never => {
  throw new HTTPException(code, { message })
}
export async function object(c: C): Promise<Record<string, unknown>> {
  let value: unknown
  try {
    value = await c.req.json()
  } catch {
    return fail(400, '请输入有效的 JSON 内容。')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return fail(400, '提交的内容格式有误。')
  return value as Record<string, unknown>
}
export function permission(v: unknown, msg: string) {
  if (v !== true) fail(403, msg)
}
export function session(c: C) {
  return c.get('session') ?? fail(401, '请先确认成年并进入工作区。')
}
