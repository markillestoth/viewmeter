import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.pw.mjs',
  outputDir: 'reports/mobile',
  use: { baseURL: 'http://127.0.0.1:4175' },
  webServer: {
    command: 'npm run preview:web',
    url: 'http://127.0.0.1:4175',
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'Android layout',
      use: {
        ...devices['Pixel 7'],
        browserName: 'chromium',
        launchOptions: { args: ['--enable-unsafe-swiftshader'] },
      },
    },
    { name: 'iPhone layout', use: { ...devices['iPhone 13'], browserName: 'webkit' } },
  ],
});
