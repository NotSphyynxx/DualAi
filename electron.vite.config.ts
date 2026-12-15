import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// All npm packages are devDependencies on purpose: Vite bundles what the app uses,
// so the packaged app ships without node_modules.
export default defineConfig({
  main: {},
  preload: {
    build: {
      // Sandboxed preloads must be a single CommonJS file.
      rollupOptions: { output: { format: 'cjs', entryFileNames: 'index.cjs' } },
    },
  },
  renderer: { plugins: [react()] },
});
