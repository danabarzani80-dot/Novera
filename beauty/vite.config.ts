import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
// Served by the Novera POS server under /beauty.
export default defineConfig({
  root,
  base: '/beauty/',
  plugins: [react(), tailwindcss()],
  server: { port: 5174, proxy: { '/beauty/api': 'http://127.0.0.1:3000' } },
  build: { outDir: 'dist', emptyOutDir: true },
});
