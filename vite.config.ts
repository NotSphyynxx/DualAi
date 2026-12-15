import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'chrome120',
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { panel: 'src/panel.html', background: 'src/background.ts' },
      // The manifest names background.js, so it can't carry a hash.
      output: {
        entryFileNames: ({ name }) =>
          name === 'background' ? '[name].js' : 'assets/[name]-[hash].js',
      },
    },
  },
});
