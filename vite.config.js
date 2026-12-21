import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:https` (mode "https") serves over HTTPS on the LAN with a self-signed
// certificate, which Quest Browser needs for WebXR. See docs/quest-guide.md.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'https' ? [basicSsl({ name: 'vr-planetarium' })] : [],
  server: {
    fs: {
      allow: ['.'],
    },
  },
  build: {
    // main.js uses top-level await; Quest Browser (Chromium) supports ES2022.
    target: 'es2022',
  },
}));
