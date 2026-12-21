import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    fs: {
      allow: ['.'],
    },
  },
  build: {
    // main.js uses top-level await; Quest Browser (Chromium) supports ES2022.
    target: 'es2022',
  },
});
