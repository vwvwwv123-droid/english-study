import { defineConfig, devices } from '@playwright/test';

// 화면 흐름 확인 (실제 브라우저). npm run e2e
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  use: { baseURL: 'http://localhost:4318/', ...devices['Pixel 7'] },
  webServer: { command: 'npx vite preview --port 4318 --strictPort', url: 'http://localhost:4318/', reuseExistingServer: false },
});
