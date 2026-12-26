import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true, rollupOptions: { input: { index: 'web/index.html', panel: 'web/panel.html' } } },
});
