import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function publishAppVersion() {
  return {
    name: 'publish-app-version',
    transformIndexHtml(html) {
      if (process.env.VITE_SURFACE !== 'app') return html;
      return html.replace('<head>', '<head>\n    <meta name="rigmatch-surface" content="app" />');
    },
    closeBundle() {
      const dist = path.resolve('dist');
      if (!fs.existsSync(dist)) return;
      fs.copyFileSync(path.resolve('shared/app-version.json'), path.join(dist, 'app-version.json'));
      const index = path.join(dist, 'index.html');
      if (fs.existsSync(index)) fs.copyFileSync(index, path.join(dist, '404.html'));
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), publishAppVersion()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve('index.html'),
        embed: path.resolve('embed.html'),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
    },
    watch: {
      ignored: ['**/release/**'],
    },
  },
});
