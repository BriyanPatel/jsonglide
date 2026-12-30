// Runs Google's real gtag.js against the built page: npm run check:google [-- chromium firefox webkit] [-- --tag=file.js]
// It downloads the public script once. Every request a browser makes is answered here, so no visit is ever counted.
// It shows that one visitor keeps one number on this site and on keyframery.com, in both orders.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as playwright from 'playwright';
import { serve } from './serve.mjs';
import config from '../src/analytics.json' with { type: 'json' };

const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith('-'));
const file = args.find((a) => a.startsWith('--tag='))?.slice(6);
const id = config.measurementId, HOME = `https://${config.host}/`, OTHER = `https://${config.sharedWith}/`;
const tag = file ? readFileSync(file, 'utf8') : await (await fetch(`https://www.googletagmanager.com/gtag/js?id=${id}`)).text();
if (!tag.includes(id)) throw new Error('this is not the script for our measurement ID');
const server = await serve(join(import.meta.dirname, '../dist'));
// What keyframery.com does: the plain tag, nothing else.
const other = `<!doctype html><title>Stand-in</title><script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script><script>window.dataLayer=[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${id}')</script>`;

async function world(browser) {
  const context = await browser.newContext();
  const hits = [], asked = [];
  await context.route(/^https?:/, async (route) => {
    const r = route.request(), u = new URL(r.url());
    if (u.origin + '/' === HOME) {
      const f = await fetch(server.url + u.pathname.slice(1));
      return route.fulfill({ status: f.status, headers: Object.fromEntries(f.headers), body: Buffer.from(await f.arrayBuffer()) });
    }
    if (u.origin + '/' === OTHER) return u.pathname === '/' ? route.fulfill({ contentType: 'text/html', body: other }) : route.fulfill({ status: 404 });
    asked.push(u.hostname);
    if (u.pathname === '/gtag/js') return route.fulfill({ contentType: 'text/javascript', body: tag });
    if (u.pathname.endsWith('/g/collect')) for (const line of (r.postData() || '').split('\n')) hits.push({ host: u.hostname, ...Object.fromEntries(u.searchParams), ...Object.fromEntries(new URLSearchParams(line)) });
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await context.newPage();
  const cookie = async () => (await context.cookies(OTHER)).find((c) => c.name === '_ga');
  const hit = async (event, from) => { for (let i = 0; i < 200; i++) { const h = hits.find((h) => h.en === event && h.tid === id && h.dl?.startsWith(from)); if (h) return h; await page.waitForTimeout(50); } throw new Error(`no ${event} from ${from}`); };
  const answer = async (word) => { await page.goto(HOME); await page.click(word === 'yes' ? '#ask [data-answer=yes]' : '#ask-again'); await page.waitForTimeout(200); };
  return { context, page, hits, asked, cookie, hit, answer };
}
const same = (what, a, b) => { if (a !== b) throw new Error(`${what}: ${a}, wanted ${b}`); };

let failed = false;
await Promise.all((names.length ? names : ['chromium', 'firefox', 'webkit']).map(async (name) => {
  const browser = await playwright[name].launch();
  const run = async (title, f) => { try { console.log(`ok ${name}: ${title}. ${await f(await world(browser))}`); } catch (e) { failed = true; console.log(`x ${name}: ${title}. ${e.message.split('\n')[0]}`); } };
  await Promise.all([
    run('first here, then keyframery.com', async ({ context, page, asked, cookie, hit, answer, hits }) => {
      same('cookies before a yes', (await context.cookies()).length, 0);
      await answer('yes');
      const here = await hit('page_view', HOME);
      const only = [...new Set(asked)].sort().join(' ');
      same('hosts asked from this site', only, 'www.google-analytics.com www.googletagmanager.com');
      const made = await cookie();
      if (!new RegExp(`^GA1\\.1\\.${here.cid.replace('.', '\\.')}$`).test(made.value) || made.domain !== `.${config.sharedWith}` || !made.secure || made.sameSite !== 'Lax') throw new Error(`cookie ${JSON.stringify(made)}`);
      await page.click('.foot [data-count=keyframery_click]');
      await page.waitForURL(`${OTHER}?**`);
      const there = await hit('page_view', OTHER);
      same('number on keyframery.com', there.cid, here.cid);
      for (const w of ['utm_source=jsonglide', 'utm_medium=referral', 'utm_campaign=powered_by']) if (!there.dl.includes(w)) throw new Error(`${w} is missing in ${there.dl}`);
      same('number of the click', (await hit('keyframery_click', HOME)).cid, here.cid);
      if (hits.some((h) => h.en === 'scroll')) throw new Error('a scroll was counted that did not happen');
      // Leaving keyframery.com makes its tag send once more. That one is not from the app.
      await page.goto('about:blank'); await page.waitForTimeout(400);
      asked.length = 0;
      await page.goto(`${HOME}app/`); await page.waitForSelector('body[data-ready=yes]'); await page.waitForTimeout(400);
      same('hosts the app asks', asked.join(), '');
      await answer('withdraw');
      same('our cookie after a withdrawal', (await cookie())?.value, undefined);
      return `cid ${here.cid} here, ${there.cid} there, dl ${there.dl}`;
    }),
    run('first keyframery.com, then here', async ({ page, cookie, hit, answer }) => {
      await page.goto(OTHER);
      const there = await hit('page_view', OTHER);
      const before = await cookie();
      await answer('yes');
      const here = await hit('page_view', HOME);
      same('number here', here.cid, there.cid);
      await answer('withdraw');
      same('their cookie after a withdrawal here', (await cookie())?.value, before.value);
      return `cid ${there.cid} there, ${here.cid} here, dl ${here.dl}`;
    }),
  ]);
  await browser.close();
}));
server.close();
process.exit(failed ? 1 : 0);
