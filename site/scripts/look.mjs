// Pictures of the built page, to look at while working on it. One browser, one job after the other.
//   node scripts/look.mjs --dist=dist-anna --port=4402 --out=/tmp/anna  find  can:390  private:1440x900:dark  all:390
// A name is the id of a section, `top`, `foot`, `world@2.4` (so many windows down) or `all` (the page after the stage).
// After it: the size of the window, `dark`, `calm` for reduced motion, `x2` for a sharp screen, `nojs`.

import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const args = process.argv.slice(2), set = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = resolve(set('out', 'shots')), site = await serve(resolve(set('dist', 'dist')), Number(set('port', 0)));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
for (const job of args.filter((a) => !a.startsWith('--'))) {
  const [name, ...rest] = job.split(':'), size = rest.find((r) => /^\d+(x\d+)?$/.test(r)) ?? '1440x900', [w, h = w < 700 ? 844 : 900] = size.split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: rest.includes('x2') ? 2 : 1, colorScheme: rest.includes('dark') ? 'dark' : 'light', isMobile: w < 700, hasTouch: w < 700, reducedMotion: rest.includes('calm') || name === 'all' ? 'reduce' : 'no-preference', javaScriptEnabled: !rest.includes('nojs') });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`  ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`  error: ${e.message}`));
  await page.goto(site.url);
  await page.waitForTimeout(1500);
  const file = join(out, `${job.replace(/[:@.]/g, '-')}.png`), go = (y) => page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y);
  const [id, down] = name.split('@');
  if (id === 'all') {
    const from = await page.evaluate(() => document.getElementById('world').offsetHeight), end = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = from; y < end; y += h * .7) { await go(y); await page.waitForTimeout(140); }
    await page.waitForTimeout(500);
    await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: from, width: w, height: end - from } });
  } else {
    const y = id === 'top' ? 0 : await page.evaluate(([id, down]) => { const r = document.getElementById(id).getBoundingClientRect(); return scrollY + r.top + (down ? Number(down) * innerHeight : 0); }, [id, down]);
    await go(y);
    await page.waitForTimeout(id === 'find' ? 2600 : 1500);
    await page.screenshot({ path: file });
  }
  console.log(file, `${await page.evaluate(() => document.documentElement.scrollWidth)} px wide`);
  await page.close();
}
await browser.close();
site.close();
