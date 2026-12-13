import { defineConfig, devices } from '@playwright/test';

const ci = !!process.env.CI;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  retries: ci ? 1 : 0,
  reporter: ci ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    // Locally use the Edge already installed on Windows; CI uses Playwright's Chromium.
    ...(ci ? {} : { channel: 'msedge' }),
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], ...(ci ? {} : { channel: 'msedge' }) } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: !ci,
    timeout: 120_000,
  },
});
