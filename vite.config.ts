import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './', // GitHub Pages 하위 주소에서도 동작하게
  worker: { format: 'es' },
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
        theme_color: '#0f1b3d',
        // 안드로이드 설치용 PNG(192·512), 모양 자르기용(maskable), 그리고 SVG
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // 앱 파일과 콘텐츠(JSON)를 미리 받아 두어 오프라인에서도 열린다 (N1)
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        // 글자 인식 파일(약 41MB)은 사진 기능을 처음 쓸 때만 받는다 (scan/worker.ts가 따로 보관)
        globIgnores: ['ocr/**'],
      },
    }),
  ],
});
