import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/screens',
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  reporter: [['list'], ['html', { outputFolder: '.pipeline-reports/playwright-report', open: 'never' }]],
  outputDir: '.pipeline-reports/playwright-results',
  use: {
    browserName: 'chromium',
    headless: true,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 360, height: 800 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
  ],
})
