import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const SHELL_FILES = ['index.html', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'manifest.webmanifest'];
const CACHE_SENTINEL = "const CACHE='avaz-shell-v1';";
const ASSETS_SENTINEL = "const STATIC_ASSETS=['/','/icon.svg','/icon-192.png','/icon-512.png','/apple-touch-icon.png','/manifest.webmanifest'];";
export default defineConfig({
  plugins: [react(), {
    name: 'offline-precache',
    async closeBundle() {
      const root = path.resolve(import.meta.dirname, 'dist');
      const assets = (await readdir(path.join(root, 'assets'))).filter(name => /\.(js|css|wasm)$/.test(name)).sort().map(name => `/assets/${name}`);
      const hash = createHash('sha256').update(assets.join(','));
      for (const file of SHELL_FILES) {
        hash.update('\0').update(file).update('\0').update(await readFile(path.join(root, file)));
      }
      const version = hash.digest('hex').slice(0, 12);
      const source = await readFile(path.resolve(import.meta.dirname, 'public/sw.js'), 'utf8');
      if (!source.includes(CACHE_SENTINEL) || !source.includes(ASSETS_SENTINEL)) {
        throw new Error('offline-precache: expected cache/assets sentinels in public/sw.js');
      }
      const precache = ['/', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/manifest.webmanifest', ...assets];
      const built = source
        .replace(CACHE_SENTINEL, `const CACHE='avaz-shell-${version}';`)
        .replace(ASSETS_SENTINEL, `const STATIC_ASSETS=${JSON.stringify(precache)};`);
      await writeFile(path.join(root, 'sw.js'), built);
    },
  }],
  build: { target: ['chrome109', 'safari16'], sourcemap: false },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3000', '/auth': 'http://127.0.0.1:3000' } },
  worker: { format: 'es' },
});
