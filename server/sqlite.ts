import { DatabaseSync } from 'node:sqlite'
import { chmodSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Store, Value } from './storage.ts'
export function openStore(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(resolve(file)), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  if (file !== ':memory:') chmodSync(file, 0o600)
  db.exec(
    'PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)',
  )
  const directory = fileURLToPath(new URL('../drizzle/', import.meta.url))
  for (const name of readdirSync(directory)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!db.prepare('SELECT name FROM migrations WHERE name=?').get(name)) {
        db.exec(readFileSync(resolve(directory, name), 'utf8'))
        db.prepare('INSERT INTO migrations VALUES (?)').run(name)
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      db.close()
      throw e
    }
  }
  const store: Store = {
    async one<T>(sql: string, ...args: Value[]) {
      return db.prepare(sql).get(...args) as T | undefined
    },
    async many<T>(sql: string, ...args: Value[]) {
      return db.prepare(sql).all(...args) as T[]
    },
    async write(sql, ...args) {
      return Number(db.prepare(sql).run(...args).changes)
    },
  }
  return { store, close: () => db.close() }
}
