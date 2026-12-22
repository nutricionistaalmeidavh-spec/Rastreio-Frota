import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Lista para o modo offline: tudo que a tela inicial usa. O mapa fica de fora, porque só funciona com internet. */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  closeBundle() {
    const html = readFileSync('dist/index.html', 'utf8');
    const lista = ['/', '/icone.png', ...readdirSync('dist/assets').filter((f) => html.includes(f) || /inter-latin(-ext)?-wght|overpass-latin-wght/.test(f)).map((f) => `/assets/${f}`)];
    const versao = createHash('sha256').update(html + lista.join() + readFileSync('web/sw.modelo.js')).digest('hex').slice(0, 12);
    writeFileSync('dist/sw.js', readFileSync('web/sw.modelo.js', 'utf8').replace('__VERSAO__', versao).replace('__ARQUIVOS__', JSON.stringify(lista)));
  },
});
export default defineConfig({ root: 'web', plugins: [react(), offline()], build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1200 } });
