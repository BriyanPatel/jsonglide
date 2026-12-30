// Sharp details of the app for "What it can do": node scripts/feature-pictures.mjs
// The app is used as in app-pictures.mjs, then one part of the window is photographed at a high resolution, in both themes.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { appPictures } from './app-pictures.mjs';

const site = join(import.meta.dirname, '..'), temp = mkdtempSync(join(tmpdir(), 'jsonglide-'));
// In the picture of the app `from`: x, y, width, height in a window of 1600 x 1000, and how many times sharper.
const parts = {
  'do-csv': { from: 'formats', at: [534, 450, 193, 225], x: 5 },
  'do-fault': { from: 'schema', at: [336, 427, 201, 246], x: 5 },
  'do-faults': { from: 'schema', at: [1221, 44, 379, 640], x: 3 },
  'do-jq': { from: 'jq', at: [1221, 44, 379, 500], x: 3.4 },
  'do-jq-map': { from: 'jq', at: [470, 92, 290, 330], x: 4 },
  'do-types': { from: 'types', at: [1221, 44, 379, 640], x: 3.4 },
};
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
for (const theme of ['light', 'dark']) await appPictures(browser, pathToFileURL(join(site, '.generated/app/index.html')).href, theme, async (page, name) => {
  const mine = Object.entries(parts).filter(([, p]) => p.from === name);
  if (!mine.length) return;
  const cdp = await page.context().newCDPSession(page);
  for (const [file, { at: [x, y, width, height], x: deviceScaleFactor }] of mine) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor, mobile: false });
    await page.waitForTimeout(900);
    const png = join(temp, `${file}-${theme}.png`), { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width, height, scale: 1 } });
    writeFileSync(png, Buffer.from(data, 'base64'));
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', png, '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-frames:v', '1', '-c:v', 'libsvtav1', '-preset', '4', '-crf', '32', '-svtav1-params', 'scm=0', join(site, `src/pictures/${file}-${theme}.avif`)], { env: { ...process.env, SVT_LOG: '1' } });
  }
});
await browser.close();
rmSync(temp, { recursive: true });
