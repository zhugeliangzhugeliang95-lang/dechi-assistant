import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
await build({
  entryPoints: ['server/worker.ts'],
  outfile: 'dist/server/index.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  legalComments: 'eof',
})
const root = 'dist/client'
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile())
  .map((f) => resolve(f.parentPath, f.name).slice(resolve(root).length))
  .filter((p) => p !== '/sw.js' && !p.startsWith('/ocr/'))
  .sort()
const digest = createHash('sha256')
for (const f of files) {
  digest.update(f)
  digest.update(await readFile(root + f))
}
const cache = 'dechi-public-' + digest.digest('hex').slice(0, 15)
const entries = files.map((x) => (x === '/index.html' ? '/' : x))
const sw = `const CACHE=${JSON.stringify(cache)};
const PUBLIC=${JSON.stringify(entries)};
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(PUBLIC.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('dechi-public-')&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||url.search||!PUBLIC.includes(url.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(req.mode==='navigate'){
      try{const res=await fetch(req);if(res.ok)return res;}catch{}
    }
    return (await cache.match(url.pathname))||fetch(req);
  })());
});`
await writeFile(root + '/sw.js', sw)
if (existsSync('.openai/hosting.json')) {
  await mkdir('dist/.openai', { recursive: true })
  await cp('.openai/hosting.json', 'dist/.openai/hosting.json')
}
console.log('已构建离线阅读资源、PWA 和服务端 Worker。')
