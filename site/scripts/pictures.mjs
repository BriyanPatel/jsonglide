// Uses every tool of the app, so the build of a new app stops where the page would say something untrue, and photographs the
// two views that turn over in "What it can do": node scripts/pictures.mjs
// The details of the other scenes come from scripts/feature-pictures.mjs, the opening and public/social.png from stage3d/stills.mjs.

import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { H, W, appPictures } from './app-pictures.mjs';

const site = join(import.meta.dirname, '..'), shown = ['app', 'table'];
const temp = mkdtempSync(join(tmpdir(), 'jsonglide-')), running = [];
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
await Promise.all(['light', 'dark'].map(async (theme) => {
  const boxes = await appPictures(browser, pathToFileURL(join(site, '.generated/app/index.html')).href, theme, async (page, name) => {
    if (!shown.includes(name)) return;
    const png = join(temp, `${name}-${theme}.png`);
    await page.screenshot({ path: png });
    // Without scm=0 the encoder can hang on pictures of text. Encoding runs beside the browser.
    running.push(promisify(execFile)('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', png, '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-frames:v', '1', '-c:v', 'libsvtav1', '-preset', '4', '-crf', '33', '-svtav1-params', 'scm=0', join(site, `src/pictures/${name}-${theme}.avif`)]));
  });
  if (theme === 'light') writeFileSync(join(site, 'src/app-picture.json'), JSON.stringify({ w: W * 2, h: H * 2, boxes }) + '\n');
}));
await Promise.all(running);
await browser.close();
rmSync(temp, { recursive: true });
console.log('Pictures of the app written to src/pictures.');
