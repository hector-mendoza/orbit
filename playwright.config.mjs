import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.{js,mjs,ts}',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3105',
    reducedMotion: 'reduce',
    // Set PW_CHROMIUM_PATH to use a Chromium that is already installed.
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: 'python3 -m http.server 3105 --directory src',
    url: 'http://localhost:3105/index.html',
    reuseExistingServer: false,
  },
});
