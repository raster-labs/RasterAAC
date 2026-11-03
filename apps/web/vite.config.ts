import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
export default defineConfig({
  plugins: [react(), {
    name: 'offline-precache',
    async closeBundle() {
      const root=path.resolve(import.meta.dirname,'dist');
      const assets=(await readdir(path.join(root,'assets'))).filter(name=>/\.(js|css|wasm)$/.test(name)).map(name=>`/assets/${name}`);
      const version=createHash('sha256').update(assets.join(',')).digest('hex').slice(0,12);
      const source=await readFile(path.resolve(import.meta.dirname,'public/sw.js'),'utf8');
      await writeFile(path.join(root,'sw.js'),source.replace("const CACHE='avaz-shell-v1';",`const CACHE='avaz-shell-${version}';`).replace("['/','/icon.svg','/manifest.webmanifest']",JSON.stringify(['/','/icon.svg','/manifest.webmanifest',...assets])));
    },
  }],
  build: { target: ['chrome109', 'safari16'], sourcemap: false },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3000', '/auth': 'http://127.0.0.1:3000' } },
  worker: { format: 'es' },
});
