import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './', // GitHub Pages 하위 주소에서도 동작하게
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: '영어공부',
        short_name: '영어공부',
        lang: 'ko',
        start_url: '.',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1f6feb',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // 앱 파일과 콘텐츠(JSON)를 미리 받아 두어 오프라인에서도 열린다 (N1)
        globPatterns: ['**/*.{js,css,html,svg,json,woff2}'],
      },
    }),
  ],
});
