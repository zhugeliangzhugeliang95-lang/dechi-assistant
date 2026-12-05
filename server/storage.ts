export type Value = string | number | null
export interface Store {
  one<T>(sql: string, ...args: Value[]): Promise<T | undefined>
  many<T>(sql: string, ...args: Value[]): Promise<T[]>
  write(sql: string, ...args: Value[]): Promise<number>
}
export interface SqlBinding {
  prepare(sql: string): { bind(...values: Value[]): Statement } & Statement
}
interface Statement {
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}
export function cloudStore(db: SqlBinding): Store {
  const query = (sql: string, args: Value[]) =>
    args.length ? db.prepare(sql).bind(...args) : db.prepare(sql)
  return {
    async one<T>(sql: string, ...args: Value[]) {
      return (await query(sql, args).first<T>()) ?? undefined
    },
    async many<T>(sql: string, ...args: Value[]) {
      return (await query(sql, args).all<T>()).results
    },
    async write(sql: string, ...args: Value[]) {
      return (await query(sql, args).run()).meta.changes
    },
  }
}
export const DAY = 86_400_000
export async function prune(db: Store, now = Date.now()) {
  await db.write('DELETE FROM free_practice WHERE expires <= ?', now)
  await db.write('DELETE FROM memories WHERE expires <= ?', now)
  await db.write('DELETE FROM sessions WHERE expires <= ?', now)
}
