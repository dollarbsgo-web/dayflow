import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build` makes the installable offline app in dist/.
// `vite build --mode single` makes one self-contained HTML file in dist-single/.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile(), { name: 'no-pwa', transformIndexHtml: { order: 'pre' as const, handler: (h: string) => h.replace(/<!--pwa-->.*<!--\/pwa-->\n/, '') } }] : [])],
  publicDir: mode === 'single' ? false : 'public',
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 1500 },
}));
