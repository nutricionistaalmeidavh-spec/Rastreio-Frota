import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Telas do montador, abertas por dentro do painel de licenças. */
export default defineConfig({ root: 'montador', base: '/api/owner/campo/montador/', plugins: [react()], build: { outDir: '../dist-central', emptyOutDir: true, assetsInlineLimit: 0 } });
