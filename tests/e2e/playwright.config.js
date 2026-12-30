import { defineConfig } from '@playwright/test';

const report = process.env.ATLAS_RESULTS;
export default defineConfig({
  testDir: '.',
  globalSetup: './setup.js',
  outputDir: process.env.ATLAS_OUTPUT ?? '../../build/e2e',
  timeout: 45_000,
  expect: { timeout: 8000 },
  workers: 5,
  fullyParallel: true,
  retries: 0,
  forbidOnly: true,
  reporter: report ? [['list'], ['json', { outputFile: report }]] : [['list']],
  use: { viewport: { width: 1280, height: 800 }, trace: 'off', actionTimeout: 8000 },
  projects: [
    { name: 'core', testMatch: 'core/*.spec.js' },
    // The full Chromium, because its small headless twin draws without the graphics card.
    { name: 'chromium', testMatch: 'ui/*.spec.js', use: { browserName: 'chromium', channel: 'chromium' } },
    // The other browsers run the main paths, and every test with @everywhere in its title or tag.
    { name: 'firefox', testMatch: 'ui/*.spec.js', grep: /ui\/main\.spec\.js|@everywhere/, use: { browserName: 'firefox' } },
    { name: 'webkit', testMatch: 'ui/*.spec.js', grep: /ui\/(main|small)\.spec\.js|@everywhere/, use: { browserName: 'webkit' } },
  ],
});
