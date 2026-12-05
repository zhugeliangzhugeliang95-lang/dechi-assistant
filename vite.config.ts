import { defineConfig } from 'vite'
export default defineConfig({
  build: { outDir: 'dist/client', target: ['es2022', 'safari16.4'], emptyOutDir: true },
  server: { host: '127.0.0.1' },
})
