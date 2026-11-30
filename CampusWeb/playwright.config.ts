import { defineConfig } from '@playwright/test'

const baseURL = process.env.CAMPUS_WEB_BASE_URL ?? 'http://127.0.0.1:5173'
export default defineConfig({
  testDir: './tests',
  timeout: 7 * 60_000,
  expect: { timeout: 12_000 },
  workers: 1,
  use: { baseURL, viewport: { width: 1440, height: 1000 }, actionTimeout: 15_000, screenshot: 'only-on-failure' },
  webServer: process.env.CAMPUS_WEB_BASE_URL ? undefined
    : { command: 'npm run dev -- --host 127.0.0.1', url: baseURL, reuseExistingServer: true },
})
