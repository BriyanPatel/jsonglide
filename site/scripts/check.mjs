// Tests the built page the way visitors use it: node scripts/check.mjs [chromium firefox webkit] [--speed] [--dist=dist-anna] [--port=4402] [--only=words] [--one]
// The browsers run side by side. Frame times are measured afterwards, alone, so nothing disturbs them.

import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as playwright from 'playwright';
import { rules, serve } from './serve.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const asked = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const names = asked.length ? asked : ['chromium', 'firefox', 'webkit'];
const set = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, dist = join(site, set('dist', 'dist'));
const server = await serve(dist, Number(set('port', 0)));
const parts = JSON.parse(readFileSync(join(site, 'src/features.json'), 'utf8')).works;
const results = [];
let restarted = 0;
const wait = (ms) => new Promise((go) => setTimeout(go, ms));

async function until(what, f, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { try { last = await f(); if (last) return last; } catch (e) { last = e.message; } await wait(60); }
  throw new Error(`${what} did not happen (${JSON.stringify(last)})`);
}
const equal = (what, a, b) => { if (a !== b) throw new Error(`${what}: ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };

async function test(kind, title, options, run) {
  const { browser, name } = kind;
  // The notice about counting is answered beforehand, except where it is the subject.
  const { ask, real, ...rest } = options;
  const context = await (options.colorScheme === 'dark' && kind.dark || browser).newContext({ viewport: { width: 1440, height: 900 }, ...rest });
  if (!ask) await context.addInitScript(() => { try { localStorage.setItem('jsonglide.site.statistics', 'no'); } catch { /* a page without storage */ } });
  const page = await context.newPage();
  if (name === 'firefox') {
    // Playwright's Firefox sometimes never starts a visit, also of a page without scripts. Only then, with the tab
    // still where it was, the visit is started once more, and the result says so.
    const go = page.goto.bind(page);
    page.goto = async (url) => {
      const from = page.url();
      try { return await go(url, { timeout: 8000 }); } catch (e) {
        if (page.url() !== from) throw e;
        restarted++;
        return go(url);
      }
    };
  }
  const problems = [];
  // Firefox comments on how the app's engine fills its textures. That costs a little time once and changes nothing.
  const expected = name === 'firefox' ? [/WebGL warning: texSubImage: (Texture has not been initialized|Tex image TEXTURE_2D_ARRAY level 0 is incurring)/, /drawArraysInstanced: Tex image TEXTURE_2D level 0 is incurring lazy/, /Layout was forced before the page was fully loaded.*count\.html/] : [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !expected.some((r) => r.test(m.text()))) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  if (!options.real) page.on('request', (r) => { const u = r.url(); if (!u.startsWith(server.url) && !/^(data|blob|about):/.test(u)) problems.push(`outside request: ${u}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !expected.some((x) => x.test(String(r.status())))) problems.push(`${r.status()} ${r.url()}`); });
  const started = Date.now();
  let error = '';
  try { await run(page, expected, context); if (problems.length) throw new Error([...new Set(problems)].join(' | ')); } catch (e) { error = e.message.split('\n').slice(0, 7).join(' '); }
  await context.close();
  results.push({ name, title, error, ms: Date.now() - started });
}
// The moving stage stands. In a page that asks for less motion finished pictures stand instead.
const moving = async (page, path = '') => { await page.goto(server.url + path); await page.waitForSelector('html.moves.on', { timeout: 30000 }); };
const resting = async (page) => { await page.goto(server.url); if (await page.evaluate(() => document.documentElement.matches('.moves, .on'))) throw new Error('the stage must not run here'); };
const go = (page, id) => page.evaluate((id) => document.getElementById(id).scrollIntoView({ behavior: 'instant', block: 'start' }), id);
const toBench = async (page) => { await go(page, 'bench'); await until('the canvas in the demo', () => page.evaluate(() => !!document.querySelector('[data-host=bench] canvas'))); };
const phone = kindName => ({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(kindName === 'firefox' ? {} : { isMobile: true }) });
const down = (page, n) => page.evaluate((n) => scrollTo({ top: innerHeight * n, behavior: 'instant' }), n);

function tests(kind) {
  const list = [];
  const add = (title, options, run) => list.push(Object.assign(() => test(kind, title, options, run), { title }));
  for (const [width, height, touch] of [[320, 568, true], [360, 740, true], [390, 844, true], [768, 1024, true], [1440, 900, false], [1920, 1080, false]]) {
    for (const colorScheme of ['light', 'dark']) {
      add(`${width} px, ${colorScheme}: whole page, no sideways scroll, no layout shift`, { viewport: { width, height }, colorScheme, hasTouch: touch && kind.name !== 'firefox' }, async (page) => {
        if (kind.name === 'chromium') await page.addInitScript(() => { window.shift = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.shift += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
        await moving(page);
        equal('theme', await page.evaluate(() => document.documentElement.dataset.theme), colorScheme);
        const far = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < far; y += height * 0.8) {
          await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y);
          await wait(35);
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (wide > 0) throw new Error(`sideways scroll of ${wide} px at ${Math.round(y)}`);
        }
        if (kind.name === 'chromium') { const shift = await page.evaluate(() => window.shift); if (shift > 0.01) throw new Error(`layout shift ${shift.toFixed(4)}`); }
        const cut = await page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,p,summary,.button,.chip,output,dd')].filter((n) => { const r = n.getBoundingClientRect(); return r.width && getComputedStyle(n).visibility !== 'hidden' && !n.closest('.stage,.ask') && (r.left < -1 || r.right > innerWidth + 1); }).map((n) => n.textContent.trim().slice(0, 40)));
        if (cut.length) throw new Error(`cut off: ${cut.join(', ')}`);
      });
    }
  }
  for (const small of [false, true]) add(`the opening${small ? ' on a phone' : ''}: it stands, follows the scroll, rests, and comes back`, { ...(small ? phone(kind.name) : {}), bypassCSP: true }, async (page) => {
    await moving(page);
    const seen = () => page.evaluate(() => [...document.querySelectorAll('.place')].filter((n) => [...n.querySelectorAll('[data-pin]')].some((q) => { const r = q.getBoundingClientRect(); return Number(getComputedStyle(q).opacity) > 0.8 && getComputedStyle(q).visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight; })).map((n) => n.dataset.place).join());
    await until('the first words', async () => (await seen()) === 'first');
    const drawn = await page.evaluate(() => { const c = document.getElementById('map'), r = c.getBoundingClientRect(); return r.width >= innerWidth && c.width > 0; });
    equal('the stage fills the window', drawn, true);
    const far = await page.evaluate(() => document.getElementById('world').offsetHeight / innerHeight - 1), met = new Set();
    for (let s = 0; s <= far; s += 0.25) { await down(page, s); await wait(260); for (const n of (await seen()).split(',')) met.add(n); }
    for (const n of ['first', 'numbers', ...(parts.compare ? ['compare'] : []), ...(parts.check ? ['check'] : [])]) if (!met.has(n)) throw new Error(`"${n}" was never seen: ${[...met]}`);
    await down(page, 0);
    await until('the way back', async () => (await seen()) === 'first');
  });
  add('nothing is drawn while nothing moves, or out of view', {}, async (page) => {
    await page.addInitScript(() => { window.drawn = 0; for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const real = WebGL2RenderingContext.prototype[n]; WebGL2RenderingContext.prototype[n] = function (...a) { window.drawn++; return real.apply(this, a); }; } });
    await moving(page);
    const quiet = async (what) => { let last = -1, same = 0; await until(`rest ${what}`, async () => { const n = await page.evaluate(() => window.drawn); same = n === last ? same + 1 : 0; last = n; await wait(150); return same > 4; }, 12000); };
    await quiet('at the top');
    if (!(await page.evaluate(() => window.drawn))) throw new Error('nothing was drawn at all');
    await go(page, 'questions'); await quiet('at the questions');
    const before = await page.evaluate(() => window.drawn);
    await page.mouse.move(400, 300); await page.mouse.move(700, 500, { steps: 6 }); await page.evaluate(() => scrollBy({ top: 200, behavior: 'instant' })); await wait(500);
    equal('drawn far below the stage', await page.evaluate(() => window.drawn), before);
  });
  add('the clock on this computer measures, shows a live map and frees it', {}, async (page) => {
    await moving(page);
    await go(page, 'clock');
    await until('its code', () => page.evaluate(() => performance.getEntriesByType('resource').some((r) => /clock-/.test(r.name) && /js$/.test(r.name))));
    await wait(200);
    await page.click('[data-proof="2"]');
    await page.waitForSelector('#clock[data-is=done]', { timeout: 60000 });
    const n = JSON.parse(readFileSync(join(site, 'src/numbers.json'), 'utf8')).numbers;
    const [what, time, said] = await page.evaluate(() => ['proof-what', 'proof-time', 'proof-said'].map((id) => document.getElementById(id).textContent));
    const cards = Number(what.replace(/ cards, your computer$/, '').replaceAll(',', ''));
    if (Math.round(cards / 1000) * 1000 !== Number(String(n.proof_s.value ?? n.proof_s.text).replaceAll(',', ''))) throw new Error(`cards: ${what}`);
    if (!/^\d+\.\d+ s$/.test(time) || !/^Measured just now in this browser/.test(said)) throw new Error(`${time} ${said}`);
    equal('map', await page.locator('#proof-map canvas').count(), 1);
    await down(page, 0);
    await until('the map is closed', async () => (await page.locator('#proof-map canvas').count()) === 0);
  });
  add('the app turns from the map to the table', {}, async (page) => {
    await moving(page);
    const side = () => page.evaluate(() => Number(getComputedStyle(document.querySelector('.both-pin')).getPropertyValue('--turn')));
    if (!(await page.evaluate(() => CSS.supports('animation-timeline: view()')))) return;
    const at = (k) => page.evaluate((k) => { const r = document.querySelector('.both').getBoundingClientRect(); scrollTo({ top: scrollY + r.top + k * (r.height - innerHeight), behavior: 'instant' }); }, k);
    await at(0.02); await wait(300);
    equal('the map', await side(), 0);
    await at(0.98); await wait(300);
    equal('the table', await side(), 1);
  });
  const demo = async (page) => {
    await page.click('[data-try=find]');
    await until('the only result', async () => (await page.textContent('#found')) === '1 of 1');
    await until('its panel', async () => /status/.test(await page.textContent('#crumbs')));
    equal('value', await page.inputValue('#value'), 'dark');
    // The page rolls to the map by itself. Nobody can press a button that is still moving.
    let last = -1; await until('the page at rest', async () => { const y = await page.evaluate(() => scrollY), same = y === last; last = y; await wait(120); return same; });
    await page.click('[data-try=fix]');
    await until('the comparison', async () => /^This page saved the file and compared it with the original\. The change is here, at byte [\d,]+\. The other [\d,]+ bytes are the same\.$/.test(await page.textContent('#diff-text')));
    equal('lines', await page.textContent('#diff-lines'), '"status": "dark",\n"status": "lit",');
    await page.click('#undo');
    await until('undone', async () => /^Undone\. All [\d,]+ bytes are the same as before\.$/.test(await page.textContent('#result')));
    equal('old value', await page.inputValue('#value'), 'dark');
  };
  add('find the dark light, set it to lit, compare, undo', {}, async (page) => { await moving(page); await toBench(page); await demo(page); });
  add('the same on a phone, and no engine before it is needed', phone(kind.name), async (page) => {
    await moving(page);
    await wait(1200);
    equal('engine files at the top of the page', await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /wasm|core-|find-/.test(r.name)).length), 0);
    await go(page, 'bench');
    await wait(500);
    await demo(page);
  });
  add('path, own edit, refusal, no result', {}, async (page) => {
    await moving(page);
    await toBench(page);
    await page.fill('#query', '$.seas.azores.lights[12].height');
    await page.press('#query', 'Enter');
    await until('the path', async () => (await page.textContent('#found')) === 'Path' && /height/.test(await page.textContent('#crumbs')));
    await page.fill('#value', '123.450');
    await page.press('#value', 'Enter');
    await until('the lines', async () => /"height": 123\.450,/.test(await page.textContent('#diff-lines')));
    equal('value after the edit', await page.inputValue('#value'), '123.450');
    await page.fill('#value', 'not a number');
    await page.press('#value', 'Enter');
    await until('a refusal', () => page.evaluate(() => document.getElementById('result').classList.contains('bad')));
    await page.fill('#query', '$.seas.nowhere');
    await page.press('#query', 'Enter');
    await until('no result', async () => /Nothing|No such/.test(await page.textContent('#found')));
  });
  add('the map in the page can be dragged', { bypassCSP: true }, async (page) => {
    await moving(page);
    await page.locator('[data-host=bench]').scrollIntoViewIfNeeded();
    await wait(500);
    const box = await page.locator('[data-host=bench]').boundingBox();
    const before = await page.locator('[data-host=bench]').screenshot();
    await page.mouse.move(box.x + 300, box.y + 250);
    await page.mouse.down();
    await page.mouse.move(box.x + 480, box.y + 330, { steps: 8 });
    await page.mouse.up();
    await wait(400);
    if (before.equals(await page.locator('[data-host=bench]').screenshot())) throw new Error('nothing moved');
  });
  add('the policy stops a page from sending', {}, async (page, expected) => {
    expected.push(/Content.Security.Policy|Refused to connect|violates|blocked|Fetch API cannot load/i);
    await moving(page);
    await go(page, 'private');
    await until('its code', () => page.evaluate(() => performance.getEntriesByType('resource').some((r) => /private-.*js$/.test(r.name))));
    await wait(400);
    await page.click('#send');
    await until('the answer', async () => /named the rule: connect-src/.test(await page.textContent('#sent')));
  });
  add('a failed request without the browser\'s report is not called proof', {}, async (page, expected) => {
    expected.push(/.*/);
    await page.addInitScript(() => { const real = window.addEventListener; window.addEventListener = function (t, ...rest) { if (t !== 'securitypolicyviolation') real.call(this, t, ...rest); }; });
    await moving(page);
    await go(page, 'private');
    await until('its code', () => page.evaluate(() => performance.getEntriesByType('resource').some((r) => /private-.*js$/.test(r.name))));
    await wait(400);
    await page.click('#send');
    await until('the answer', async () => /^Could not tell/.test(await page.textContent('#sent')), 6000);
  });
  add('type any JSON: lost, restyled, unchanged, not valid', {}, async (page) => {
    await moving(page);
    await go(page, 'exact');
    await until('its code', async () => (await page.textContent('#try-out')) !== '');
    equal('at the start', await page.textContent('#try-out'), '12345678901234567000');
    equal('marked', await page.textContent('#try-out mark'), '000');
    for (const [json, out, kind] of [['{"key": "a", "key": "b"}', '{"key":"b"}', 'lost'], ['1.0E-400', '0', 'lost'], ['1e400', 'null', 'lost'], ['1.500', '1.5', 'restyled'], ['[1, 2]', '[1,2]', 'restyled'], ['{"2":1,"1":[]}', '{"1":[],"2":1}', 'restyled'], ['"caf\\u00e9"', '"café"', 'restyled'], ['true', 'true', 'same'], ['100000', '100000', 'same'], ['{"a"', '', 'bad']]) {
      await page.fill('#try-in', json);
      equal(`result of ${json}`, await page.textContent('#try-out'), out);
      equal(`verdict on ${json}`, await page.getAttribute('#try', 'data-is'), kind);
    }
    await page.click('.try-more .chip >> nth=2');
    equal('example', await page.inputValue('#try-in'), '1.0E-400');
  });
  add('every other control: zoom, next result, start over, download, copy, rows that open, the bar', {}, async (page) => {
    await moving(page);
    // A jump far down gives the bar its own ground.
    await go(page, 'questions');
    await until('the ground of the bar', () => page.evaluate(() => document.documentElement.classList.contains('away')));
    await toBench(page);
    // The whole register is seen at about one percent.
    const zoom = () => page.textContent('#percent'), far = await until('the whole map at the start', async () => { const z = await zoom(); return parseFloat(z) < 5 && z; });
    for (let i = 0; i < 4; i++) { await page.click('[data-zoom=in]'); await wait(250); }
    await until('nearer', async () => parseFloat(await zoom()) > 3 * parseFloat(far));
    await page.click('[data-zoom=fit]'); await until('the whole map', async () => parseFloat(await zoom()) < 1.3 * parseFloat(far));
    await page.fill('#query', 'Reef'); await page.press('#query', 'Enter');
    await until('many results', async () => /^1 of /.test(await page.textContent('#found')));
    await page.click('#next'); await until('the second', async () => /^2 of /.test(await page.textContent('#found')));
    await page.click('#prev'); await until('the first again', async () => /^1 of /.test(await page.textContent('#found')));
    await page.click('[data-try=find]'); await until('the dark light', async () => (await page.textContent('#found')) === '1 of 1' && (await page.inputValue('#value')) === 'dark');
    await page.fill('#value', 'lit'); await page.click('#apply');
    await page.waitForSelector('#download', { state: 'visible' });
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    equal('the name of the file', file.suggestedFilename(), 'lights.json');
    const saved = JSON.parse(readFileSync(await file.path(), 'utf8'));
    equal('the saved value', saved.seas.biscay.lights[214].status, 'lit');
    await page.click('#again');
    await until('the start', () => page.evaluate(() => document.getElementById('bench').dataset.is === 'before'));
    for (const n of await page.locator('main details > summary').all()) { await n.click(); if (!(await n.evaluate((q) => q.parentElement.open))) throw new Error(`a row stays shut: ${await n.textContent()}`); }
    if (parts.npx) { await go(page, 'tools'); await wait(300); await page.click('[data-copy]'); await until('an answer', async () => /Copied|Select/.test(await page.textContent('[data-copy]'))); }
    for (const id of ['find', 'can', 'exact', 'private', 'numbers']) { await page.click(`.top nav a[href="#${id}"]`); await until(`the place ${id}`, () => page.evaluate((id) => Math.abs(document.getElementById(id).getBoundingClientRect().top) < 140, id)); }
  });
  add('headers and policies', {}, async (page) => {
    const get = async (path) => { const r = await fetch(server.url + path); return { h: r.headers, text: await r.text() }; };
    const [home, app, lost, start] = await Promise.all([get(''), get('app/'), get('nowhere'), get('index.html')]);
    for (const p of [home, app, start]) { equal('cache of a page', p.h.get('cache-control'), 'no-cache'); equal('nosniff', p.h.get('x-content-type-options'), 'nosniff'); equal('no policy in the headers', p.h.get('content-security-policy'), null); }
    const asset = home.text.match(/assets\/index-[^"]+\.js/)[0];
    equal('cache of a hashed file', (await get(asset)).h.get('cache-control'), 'public, max-age=31536000, immutable');
    equal('the app is the built one, byte for byte', app.text, readFileSync(join(site, 'app-copy/index.html'), 'utf8'));
    if (!app.text.includes(`content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:`)) throw new Error('the app lost its policy');
    if (/connect-src/.test(app.text.match(/Content-Security-Policy" content="([^"]*)/)[1])) throw new Error('the app may connect');
    for (const p of [home, lost]) { const own = p.text.match(/Content-Security-Policy" content="([^"]*)/)?.[1] ?? ''; if (!own.startsWith("default-src 'none'; script-src 'self'") || /script-src [^;]*unsafe-inline/.test(own)) throw new Error('the page has a loose policy'); }
    equal('the app is not for search engines', app.h.get('x-robots-tag'), 'noindex');
    equal('the page is', home.h.get('x-robots-tag'), null);
    const made = readdirSync(join(dist, 'assets')).filter((f) => /\.(js|css)$/.test(f)).map((f) => readFileSync(join(dist, 'assets', f), 'utf8')).join();
    if (/crack/i.test(home.text + made)) throw new Error('the page names another product');
    if (/google/i.test(app.text)) throw new Error('the app mentions Google');
    if (/google[^;]*\.com/.test(home.text.match(/Security-Policy" content="([^"]*)/)[1])) throw new Error('the page may reach Google');
    if (rules().some((r) => r.values.some(([k]) => /content-security/i.test(k)))) throw new Error('netlify.toml sets a policy');
    const plain = home.text.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
    const own = plain.match(/<[^>]*jsonglide\.keyframery\.com[^>]*>/g);
    if (own.length !== 3 || own.some((t) => !/og:url|og:image"|canonical/.test(t))) throw new Error(`own address in: ${own}`);
  });
  // The real address, answered by the test server. Google's hosts are played by this test, nothing leaves the machine.
  const HOST = 'https://jsonglide.keyframery.com/';
  // `country` is where the visitor is, for the redirect rules in netlify.toml. `region` replaces the answer of that address.
  const pretend = async (context, country, region) => {
    const away = [], hits = [], regions = [];
    await context.route(/^https?:/, async (route) => {
      const u = new URL(route.request().url());
      if (u.origin + '/' === HOST) {
        if (u.pathname === '/region') { regions.push(u.search); if (region) return region(route); }
        const r = await fetch(server.url + u.pathname.slice(1), { redirect: 'manual', headers: country ? { 'x-country': country } : {} });
        return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
      }
      if (u.href.startsWith(server.url)) return route.continue();
      away.push(u.hostname);
      if (u.hostname === 'www.googletagmanager.com') return route.fulfill({ contentType: 'text/javascript', body: `
        const send = (args) => fetch('https://region1.google-analytics.com/g/collect', { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify([...args]) });
        const list = window.dataLayer; list.forEach(send); list.push = (...a) => { a.forEach(send); return Array.prototype.push.apply(list, a); };
        try { parent.document.title; send(['LEAK']); } catch { send(['sealed']); }
        document.cookie = 'a=b'; localStorage.setItem('a', 'b');` });
      if (/\.google-analytics\.com$/.test(u.hostname)) { hits.push(`${u.search} ${route.request().postData() ?? ''}`); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
      return route.abort();
    });
    return { away, hits, regions };
  };
  const usePage = async (page) => {
    await toBench(page);
    await page.fill('#query', 'secret-search'); await page.press('#query', 'Enter');
    await go(page, 'exact'); await wait(300);
    await page.fill('#try-in', '{"secret-json": "someone@secret-mail.com"}'); await page.press('#try-in', 'Enter');
    await wait(300);
  };
  for (const [title, start] of [['before an answer', async () => {}], ['after a no', async (page) => { await page.click('#ask [data-answer=no]'); equal('notice', await page.isVisible('#ask'), false); }]]) {
    add(`analytics ${title}: no request to another host`, { ask: true, real: true }, async (page, expected, context) => {
      const { away } = await pretend(context);
      await page.goto(HOST);
      await page.waitForSelector('#ask');
      await start(page);
      await usePage(page);
      await page.evaluate(() => { const a = document.querySelector('.foot [data-count=keyframery_click]'); a.addEventListener('click', (e) => e.preventDefault()); a.click(); });
      if (/no/.test(title)) { equal('the answer after a reload', (await page.reload(), await wait(1600), await page.isVisible('#ask')), false); }
      equal('other hosts', [...new Set(away)].join(), '');
      equal('frames', page.frames().length, 1);
      equal('cookies', (await context.cookies()).length, 0);
      await page.goto(`${HOST}app/`);
      await page.waitForSelector('body[data-ready=yes]');
      equal('hosts the app asks', away.join(), '');
    });
  }
  add('analytics after a yes: only Google, only fixed names, sealed off, and it stops', { ask: true, real: true }, async (page, expected, context) => {
    const { away, hits } = await pretend(context);
    await page.goto(`${HOST}?utm_source=x&secret=secret-query#secret-hash`);
    await page.waitForSelector('#ask');
    await page.click('#ask [data-answer=yes]');
    await until('the page view', () => hits.some((h) => h.includes('"config"')));
    await usePage(page);
    await page.evaluate(() => { document.addEventListener('click', (e) => e.target.closest('a') && e.preventDefault(), true); for (const q of ['.first [data-count=open_app]', '.top [data-count=github_click]', '.foot [data-count=keyframery_click]']) document.querySelector(q).click(); });
    await until('three clicks', () => hits.filter((h) => h.includes('"event"')).length === 3);
    const all = hits.join('\n');
    for (const want of ['"open_app",{"place":"hero"', '"github_click",{"place":"top_bar"', '"keyframery_click",{"place":"footer"', 'sealed', `"page_location":"${HOST}?utm_source=x"`, '"ad_storage":"denied"']) if (!all.includes(want)) throw new Error(`missing: ${want}`);
    if (/secret|LEAK/.test(all)) throw new Error(`it leaks: ${all.match(/.{40}(secret|LEAK).{20}/)?.[0]}`);
    equal('other hosts', [...new Set(away)].sort().join(), 'region1.google-analytics.com,www.googletagmanager.com');
    equal('cookies', (await context.cookies()).map((c) => `${c.name} ${c.domain}`).join(), '_ga .keyframery.com');
    equal('storage', await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('jsonglide.site.')).join()), '');
    // The app, with the yes still standing.
    away.length = 0;
    await page.goto(`${HOST}app/`);
    await page.waitForSelector('body[data-ready=yes]');
    await page.setInputFiles('input[type=file]', { name: 'tiny.json', mimeType: 'application/json', buffer: Buffer.from('{"a":[1]}') });
    await page.waitForSelector('body[data-state=map]');
    await wait(500);
    equal('hosts the app asks', away.join(), '');
    await page.goto(`${HOST}privacy/`);
    await wait(300);
    equal('hosts the privacy page asks', away.join(), '');
    await page.goto(HOST);
    await until('it remembers', () => page.evaluate(() => document.getElementById('ask-state').textContent === 'On'));
    equal('notice', await page.isVisible('#ask'), false);
    await page.click('#ask-again');
    equal('switch', await page.textContent('#ask-state'), 'Off');
    const before = hits.length;
    equal('cookies after the no', (await context.cookies()).length, 0);
    equal('kept values', await page.evaluate(() => Object.keys(localStorage).join()), 'jsonglide.site.statistics');
    await page.evaluate(() => { const a = document.querySelector('.foot [data-count=keyframery_click]'); a.addEventListener('click', (e) => e.preventDefault()); a.click(); });
    await wait(300);
    equal('hits after the no', hits.length, before);
  });
  add('analytics: a click that leaves the page is sent, and still arrives at the app', { ask: true, real: true }, async (page, expected, context) => {
    const { hits } = await pretend(context);
    await page.goto(HOST);
    await page.click('#ask [data-answer=yes]');
    await until('the page view', () => hits.some((h) => h.includes('"config"')));
    await page.click('.top [data-count=open_app]');
    await page.waitForURL(`${HOST}app/`);
    await until('the click', () => hits.some((h) => h.includes('"open_app",{"place":"top_bar"')));
  });
  add('analytics: a cookie from keyframery.com is used and left alone', { ask: true, real: true }, async (page, expected, context) => {
    const { hits } = await pretend(context);
    await context.addCookies([{ name: '_ga', value: 'GA1.1.1234567890.1700000000', domain: '.keyframery.com', path: '/', secure: true, sameSite: 'Lax' }]);
    await page.goto(HOST);
    await page.click('#ask [data-answer=yes]');
    await until('the visitor number', () => hits.some((h) => h.includes('"client_id":"1234567890.1700000000"')));
    await page.click('#ask-again');
    equal('cookie', (await context.cookies()).map((c) => c.value).join(), 'GA1.1.1234567890.1700000000');
  });
  add('analytics without cookies: the number stays in this site', { ask: true, real: true }, async (page, expected, context) => {
    const { hits } = await pretend(context);
    await page.addInitScript(() => { if (window === top) Object.defineProperty(document, 'cookie', { get: () => '', set: () => {} }); });
    await page.goto(HOST);
    await page.click('#ask [data-answer=yes]');
    const number = await until('a number', () => page.evaluate(() => localStorage.getItem('jsonglide.site.visitor')));
    await until('the visitor number', () => hits.some((h) => h.includes(`"client_id":"${number}"`)));
  });
  add('analytics: Global Privacy Control ends an earlier yes', { ask: true, real: true }, async (page, expected, context) => {
    const { away, hits } = await pretend(context);
    await page.goto(HOST);
    await page.click('#ask [data-answer=yes]');
    await until('the page view', () => hits.some((h) => h.includes('"config"')));
    equal('cookies after the yes', (await context.cookies()).length, 1);
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { value: true, configurable: true }));
    away.length = 0;
    await page.goto(`${HOST}?again`);
    await wait(1500);
    equal('other hosts', away.join(), '');
    equal('cookies', (await context.cookies()).length, 0);
    equal('footer', await page.textContent('#ask-state'), 'Off, as your browser asks');
    equal('notice', await page.isVisible('#ask'), false);
  });
  add('analytics where no yes is needed: it counts by itself, without a notice, and can be switched off for good', { ask: true, real: true }, async (page, expected, context) => {
    const { away, hits, regions } = await pretend(context, 'US');
    await page.goto(HOST);
    await until('the page view', () => hits.some((h) => h.includes('"config"')));
    equal('notice', await page.isVisible('#ask'), false);
    equal('footer', await page.textContent('#ask-state'), 'On');
    equal('stored', await page.evaluate(() => localStorage.getItem('jsonglide.site.statistics')), null);
    equal('hosts', [...new Set(away)].sort().join(), 'region1.google-analytics.com,www.googletagmanager.com');
    equal('asked for the region', regions.join('|'), '');
    equal('answers', regions.length, 1);
    if (/country|"US"|region"/i.test(hits.join())) throw new Error('the country was sent');
    await page.click('#ask-again');
    equal('footer after switching off', await page.textContent('#ask-state'), 'Off');
    equal('cookies', (await context.cookies()).length, 0);
    away.length = regions.length = 0;
    await page.reload();
    await wait(1500);
    equal('hosts after a reload', away.join(), '');
    equal('regions after a reload', regions.length, 0);
    equal('notice after a reload', await page.isVisible('#ask'), false);
    await page.click('#ask-again');
    await until('counting again', () => away.length > 0);
  });
  add('analytics: the privacy page has the same switch, in both groups', { ask: true, real: true }, async (page, expected, context) => {
    const { away } = await pretend(context, 'IN');
    await page.goto(`${HOST}privacy/`);
    await until('on by default', async () => (await page.textContent('#ask-state')) === 'On');
    await page.click('#ask-again');
    equal('state', await page.textContent('#ask-state'), 'Off');
    await page.goto(HOST);
    await wait(1500);
    equal('hosts', away.join(), '');
    equal('notice', await page.isVisible('#ask'), false);
    const far = await context.browser().newContext(), there = await pretend(far, 'FR'), p = await far.newPage();
    await p.goto(`${HOST}privacy/`);
    await wait(600);
    equal('in France', await p.textContent('#ask-state'), 'Off');
    await p.click('#ask-again');
    await p.goto(HOST);
    await until('counting after switching on there', () => there.hits.some((h) => h.includes('"config"')));
    equal('notice in France after that', await p.isVisible('#ask'), false);
    await far.close();
  });
  for (const [title, country, region] of [['in Germany', 'DE'], ['in the United Kingdom', 'GB'], ['in Switzerland', 'CH'], ['when the country is not known', undefined], ['when the address gives no answer', 'US', (route) => route.abort()], ['when the address answers something else', 'US', (route) => route.fulfill({ status: 200, body: '<!doctype html>' })], ['when the address fails', 'US', (route) => route.fulfill({ status: 500, body: 'count' })]]) {
    add(`analytics ${title}: it asks, and nothing is loaded before`, { ask: true, real: true }, async (page, expected, context) => {
      if (region) expected.push(/500|Failed to load resource|region/);
      const { away } = await pretend(context, country, region);
      await page.goto(HOST);
      await page.waitForSelector('#ask');
      await wait(400);
      equal('hosts', away.join(), '');
      equal('footer', await page.textContent('#ask-state'), 'Off');
      equal('cookies', (await context.cookies()).length, 0);
    });
  }
  for (const [country, choice, counts] of [['DE', 'yes', true], ['DE', 'no', false], ['US', 'yes', true], ['US', 'no', false]]) add(`analytics: a stored ${choice} wins in ${country}`, { ask: true, real: true }, async (page, expected, context) => {
    const { away, hits, regions } = await pretend(context, country);
    await page.addInitScript((c) => { try { localStorage.setItem('jsonglide.site.statistics', c); } catch { /* the sealed frame */ } }, choice);
    await page.goto(HOST);
    if (counts) await until('the page view', () => hits.some((h) => h.includes('"config"'))); else { await wait(1500); equal('hosts', away.join(), ''); }
    equal('notice', await page.isVisible('#ask'), false);
    equal('the region is not asked for', regions.length, 0);
  });
  add('analytics: Global Privacy Control means no where counting starts by itself', { ask: true, real: true }, async (page, expected, context) => {
    const { away, regions } = await pretend(context, 'US');
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { value: true, configurable: true }));
    await page.goto(HOST);
    await wait(1500);
    equal('hosts and regions', away.length + regions.length, 0);
    equal('footer', await page.textContent('#ask-state'), 'Off, as your browser asks');
    equal('notice', await page.isVisible('#ask'), false);
    equal('switch', await page.isVisible('#ask-again'), false);
  });
  add('analytics on another host: a yes loads nothing', { ask: true }, async (page) => {
    await moving(page);
    await page.waitForSelector('#ask');
    await page.click('#ask [data-answer=yes]');
    await wait(500);
    equal('frames', page.frames().length, 1);
  });
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [740, 360], [1440, 900], [900, 700]]) add(`the notice at ${w} by ${h} leaves the main button free and works by keyboard`, { ask: true, viewport: { width: w, height: h } }, async (page) => {
    await page.goto(server.url);
    const size = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.waitForSelector('#ask');
    await wait(400);
    const grown = await page.evaluate(() => document.documentElement.scrollHeight) - size;
    if (Math.abs(grown) > 1) throw new Error(`the page grew by ${grown} px`);
    const meet = await page.evaluate(() => { const a = document.getElementById('ask').getBoundingClientRect(); return [...document.querySelectorAll('.first .button, .top .button')].filter((n) => { const b = n.getBoundingClientRect(); return b.width && getComputedStyle(n).visibility !== 'hidden' && b.top < innerHeight && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map((n) => n.textContent); });
    if (meet.length) throw new Error(`the notice covers ${meet}`);
    if (await page.evaluate(() => { const n = document.getElementById('ask').getBoundingClientRect(); return n.left < 0 || n.right > innerWidth || n.height > 60; })) throw new Error('the notice does not fit on one line');
    const tab = kind.name === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 14 && !(await page.evaluate(() => document.activeElement?.dataset.answer === 'no')); i++) await page.keyboard.press(tab);
    equal('focus', await page.evaluate(() => document.activeElement?.dataset.answer), 'no');
    await page.keyboard.press('Enter');
    equal('notice', await page.isVisible('#ask'), false);
    equal('remembered', await page.evaluate(() => localStorage.getItem('jsonglide.site.statistics')), 'no');
  });
  add('the notice steps aside at the numbers and comes back at the top', { ask: true }, async (page) => {
    await page.goto(server.url);
    await page.waitForSelector('#ask');
    await page.evaluate(() => document.getElementById('numbers').scrollIntoView({ behavior: 'instant' }));
    await until('it is gone', async () => !(await page.isVisible('#ask')));
    await page.click('#ask-again');
    equal('switched on at the foot', await page.evaluate(() => localStorage.getItem('jsonglide.site.statistics')), 'yes');
    equal('notice after that', await page.isVisible('#ask'), false);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // A browser may open the page again where it was left.
    await wait(1400);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await until('it is back', () => page.isVisible('#ask'));
  });
  add('privacy note, sitemap, robots, structured data', {}, async (page) => {
    const get = async (p) => (await fetch(server.url + p)).text();
    const data = JSON.parse((await get('')).match(/ld\+json">([\s\S]*?)<\/script>/)[1]);
    equal('type', data['@type'], 'SoftwareApplication');
    if (data.aggregateRating || data.review) throw new Error('invented ratings');
    if (!(await get('robots.txt')).includes('Sitemap: https://jsonglide.keyframery.com/sitemap.xml')) throw new Error('robots.txt');
    for (const [, u] of (await get('sitemap.xml')).matchAll(/<loc>(.*?)<\/loc>/g)) equal(`canonical of ${u}`, (await get(u.replace(HOST, ''))).match(/rel="canonical" href="([^"]+)/)?.[1], u);
    await page.goto(`${server.url}privacy/`);
    equal('heading', await page.textContent('h1'), 'Privacy');
    await page.click('.note a >> nth=0');
    await page.waitForURL(server.url);
  });
  add('theme button changes the page and is remembered', { colorScheme: 'light' }, async (page) => {
    await moving(page);
    await page.click('#theme');
    equal('theme', await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await page.reload();
    equal('theme after a reload', await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  });
  add('every link leads somewhere', {}, async (page) => {
    await moving(page);
    const links = await page.evaluate(() => [...new Set([...document.querySelectorAll('a')].map((a) => a.href))]);
    for (const link of links) {
      const u = new URL(link);
      if (!link.startsWith(server.url)) { if (!/^https:\/\/(github\.com|blood-lang\.org|keyframery\.com\/\?utm_source=jsonglide&utm_medium=referral&utm_campaign=powered_by$|x\.com\/briyan_dev$|marketplace\.visualstudio\.com\/items\?itemName=keyframery\.jsonglide$)/.test(link) && link !== 'mailto:briyan@keyframery.com') throw new Error(`unknown outside link ${link}`); continue; }
      if (u.hash) { if (!(await page.evaluate((h) => !!document.querySelector(h), u.hash))) throw new Error(`no target for ${u.hash}`); } else if (!(await fetch(link)).ok) throw new Error(`broken link ${link}`);
    }
  });
  add('the app opens from the page and loads a file', {}, async (page) => {
    await moving(page);
    await page.click('.first a.button >> nth=0');
    await page.waitForURL(`${server.url}app/`);
    await page.waitForSelector('body[data-ready=yes]', { timeout: 15000 });
    await page.setInputFiles('input[type=file]', { name: 'tiny.json', mimeType: 'application/json', buffer: Buffer.from('{"a":[1,2,{"b":true}]}') });
    await page.waitForSelector('body[data-state=map]');
    await until('the count', async () => /3 cards/.test(await page.textContent('#stats')));
  });
  add('reduced motion: finished pictures, nothing moves', { reducedMotion: 'reduce', bypassCSP: true }, async (page) => {
    await resting(page);
    await wait(500);
    const a = await page.screenshot();
    await wait(700);
    if (!a.equals(await page.screenshot())) throw new Error('something moves by itself');
    equal('places without a picture', await page.locator('.place').evaluateAll((l) => l.filter((n) => n.offsetHeight < innerHeight * 0.9 || !/still-/.test(getComputedStyle(n).backgroundImage)).length), 0);
    for (let y = 0; y < await page.evaluate(() => document.documentElement.scrollHeight); y += 700) { await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y); await wait(60); }
    equal('flat pictures', await page.locator('.lit img').evaluateAll((l) => l.filter((n) => n.offsetWidth && n.offsetHeight < 60).map((n) => n.currentSrc).join()), '');
    await go(page, 'bench');
    await wait(400);
    await demo(page);
  });
  add('keys alone: skip link, focus is visible, everything is reached', {}, async (page) => {
    await moving(page);
    const tab = kind.name === 'webkit' ? 'Alt+Tab' : 'Tab';
    const seen = [];
    for (let i = 0; i < 130; i++) {
      await page.keyboard.press(tab);
      const at = await page.evaluate(() => { const n = document.activeElement; if (!n || n === document.body) return null; const s = getComputedStyle(n); return { name: n.id || n.className || n.textContent.trim().slice(0, 30), text: n.textContent.trim().slice(0, 30), ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || getComputedStyle(n.closest('.lit-slab') ?? n).outlineStyle !== 'none' || n.id === 'query', area: n.offsetWidth * n.offsetHeight }; });
      if (!at) break;
      if (!at.ring) throw new Error(`no visible focus on ${at.name}`);
      if (!at.area) throw new Error(`focus on something invisible: ${at.name}`);
      seen.push(at.text || at.name);
    }
    equal('first stop', seen[0], 'Skip to the content');
    for (const want of ['Open the app', 'View on GitHub', '108,000 cards', 'Find the dark light', 'Long number', 'Try to send something', 'Copy', 'Is it free?', 'Switch on']) if (!seen.some((s) => s.startsWith(want))) throw new Error(`never reached "${want}" in ${seen.length} steps`);
  });
  add('a wrong address shows the 404 page', {}, async (page, expected) => {
    expected.push(/404/);
    await page.goto(`${server.url}no/such/page`);
    equal('heading', await page.textContent('h1'), 'This path leads nowhere');
    equal('path', await page.textContent('#lost-path'), 'page');
    await page.click('a.button >> nth=0');
    await page.waitForURL(server.url);
  });
  add('without JavaScript the text is there', { javaScriptEnabled: false }, async (page) => {
    await page.goto(server.url);
    const text = (await page.innerText('body')).replace(/\s/g, ' ');
    for (const want of ['Huge JSON,', '392 MB', '0 bytes', 'The same clock, on this computer', 'Exact numbers, kept as written', 'What it can’t do yet', 'Is it free?']) if (!text.includes(want)) throw new Error(`missing: ${want}`);
    if (/\{\{|undefined|NaN/.test(text)) throw new Error('an unfilled number');
  });
  add('when the engine fails the page stays whole', {}, async (page, expected) => {
    expected.push(/live map did not start|live map/);
    await page.addInitScript(() => { window.Worker = class { constructor() { throw new Error('no worker'); } }; });
    await page.goto(server.url);
    await go(page, 'find');
    await page.waitForSelector('html.no-map');
    for (const dead of ['.tasks', '#finder', '#start-map']) equal(`${dead} is shown`, await page.isVisible(dead), false);
    for (const there of ['#diff', '.map-off']) equal(`${there} is shown`, await page.isVisible(there), true);
  });
  add('when WebGL is missing finished pictures stand in the opening', {}, async (page, expected) => {
    expected.push(/did not start/);
    await page.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : real.call(this, kind, ...rest); }; });
    await page.goto(server.url);
    await page.waitForSelector('html.rests:not(.on)');
    equal('the title', await page.isVisible('h1'), true);
    equal('its picture', await page.evaluate(() => /still-first/.test(getComputedStyle(document.querySelector('.first')).backgroundImage)), true);
  });
  add('one h1, headings in order, a name on every control, enough contrast', {}, async (page) => {
    await moving(page);
    const heads = await page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4')].map((h) => Number(h.tagName[1])));
    equal('h1', heads.filter((n) => n === 1).length, 1);
    heads.forEach((n, i) => { if (i && n > heads[i - 1] + 1) throw new Error(`a heading of level ${n} after ${heads[i - 1]}`); });
    equal('without a name', await page.evaluate(() => [...document.querySelectorAll('button,a,input,summary,[role=application]')].filter((n) => !(n.getAttribute('aria-label') || n.textContent.trim() || n.labels?.length)).map((n) => n.outerHTML.slice(0, 80)).join()), '');
    equal('pictures without alt', await page.evaluate(() => document.querySelectorAll('img:not([alt])').length), 0);
    // Text against the ground of its section, from the darkest to the lightest place of the ground, in both themes.
    for (const theme of ['light', 'dark']) {
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      await wait(700);
      const poor = await page.evaluate(() => {
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
        const light = ([r, g, b]) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const root = getComputedStyle(document.documentElement), grounds = ['--top', '--mid', '--low'].map((n) => rgb(root.getPropertyValue(n))), bad = new Set();
        const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const n = walk.currentNode.parentElement, s = getComputedStyle(n);
          if (!walk.currentNode.data.trim() || !n.offsetWidth || n.closest('.unseen, [aria-hidden=true], :disabled, [data-pin]:not(.here)')) continue;
          let own = null;
          for (let q = n; q && !q.matches('.part, .world'); q = q.parentElement) { const b = rgb(getComputedStyle(q).backgroundColor); if (b[3] > 250) { own = b; break; } }
          const ink = rgb(s.color), a = light(ink), least = Math.min(...(own ? [own] : grounds).map((g) => { const b = light(g); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }));
          const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700);
          if (least < (large ? 3 : 4.5)) bad.add(`${n.closest('[id]')?.id} "${walk.currentNode.data.trim().slice(0, 24)}" ${least.toFixed(2)}`);
        }
        return [...bad].slice(0, 6).join('; ');
      });
      equal(`weak text, ${theme}`, poor, '');
    }
  });
  if (parts.film) add('the film opens in a window of its own and closes', {}, async (page, expected) => {
    expected.push(/film|206|404/);
    await moving(page);
    await page.click('#watch');
    await page.waitForSelector('#film[open]');
    await page.keyboard.press('Escape');
    await until('closed', async () => !(await page.isVisible('#film')));
    equal('focus is back', await page.evaluate(() => document.activeElement?.id), 'watch');
  });
  return list;
}

if (!process.argv.includes('--speed')) {
  await Promise.all(names.map(async (name) => {
    const kind = { name, browser: await playwright[name].launch(name === 'chromium' ? { args: ['--enable-gpu', '--use-angle=metal'] } : {}) };
    // Firefox forgets the asked colour scheme at the first page load, so it gets a browser that is dark from the start.
    if (name === 'firefox') kind.dark = await playwright.firefox.launch({ firefoxUserPrefs: { 'layout.css.prefers-color-scheme.content-override': 0 } });
    const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
    const list = tests(kind).filter((t) => !only || new RegExp(only).test(t.title));
    await Promise.all(Array.from({ length: process.argv.includes('--one') ? 1 : name === 'chromium' ? 3 : 2 }, async () => { for (let t; (t = list.shift());) await t(); }));
    await kind.browser.close();
    await kind.dark?.close();
  }));
  for (const r of results) if (r.error) console.log(`x ${r.name}: ${r.title}\n    ${r.error}`);
  console.log(`${results.filter((r) => !r.error).length} of ${results.length} passed${restarted ? `, ${restarted} visits started twice by Firefox` : ''}`);
}

// ---- speed, alone

const p95 = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length * 0.95)] ?? 0;
if (names.includes("chromium") && !process.argv.includes("--no-speed")) {
  const browser = await playwright.chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(server.url);
  await page.waitForSelector('html.moves.on');
  await wait(2500);
  const roll = (from, to, ms) => page.evaluate(({ from, to, ms }) => new Promise((go) => {
    const gaps = [], start = performance.now();
    let last = start;
    const step = (now) => {
      gaps.push(now - last);
      last = now;
      const t = (now - start) / ms;
      if (t >= 1) return go(gaps.slice(2));
      scrollTo({ top: from + (to - from) * t, behavior: 'instant' });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), { from, to, ms });
  const marks = await page.evaluate(() => ({ stage: document.getElementById('world').offsetHeight - innerHeight, end: document.documentElement.scrollHeight - innerHeight }));
  for (const [what, from, to, ms] of [['the opening', 0, marks.stage, 9000], ['the opening, backwards', marks.stage, 0, 6000], ['the rest of the page', marks.stage, marks.end, 9000]]) {
    const gaps = await roll(from, to, ms);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    console.log(`${what}: ${(1000 / mean).toFixed(1)} frames a second, 95% within ${p95(gaps).toFixed(1)} ms, longest ${Math.max(...gaps).toFixed(1)} ms, ${gaps.filter((g) => g > 25).length} of ${gaps.length} late`);
  }
  await browser.close();
}
// ---- weight: what a browser really fetches, first without scrolling, then on the way through the whole page
if (!process.argv.includes('--no-weight')) {
  const browser = await playwright.chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  await Promise.all([['desktop', {}], ['phone', phone('chromium')]].map(async ([what, options]) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, ...options })).newPage(), files = [];
    page.on('response', (r) => files.push(r.body().then((b) => /\.(woff2|avif|webp|png)$/.test(r.url()) ? b.length : gzipSync(b).length, () => 0)));
    const sum = async () => ((await Promise.all(files)).reduce((a, b) => a + b, 0) / 1000).toFixed(0);
    let early = 0;
    page.on('load', () => { early = files.length; });
    await page.goto(server.url);
    const opening = await (async () => ((await Promise.all(files.slice(0, early))).reduce((a, b) => a + b, 0) / 1000).toFixed(0))();
    await wait(3000);
    const first = await sum();
    for (let y = 0; y < await page.evaluate(() => document.documentElement.scrollHeight); y += 600) { await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y); await wait(60); }
    await wait(800);
    console.log(`${what}: ${opening} KB until the page is loaded, ${first} KB with everything fetched after that, ${await sum()} KB for the whole page, compressed`);
  }));
  await browser.close();
}
server.close();
process.exit(results.some((r) => r.error) ? 1 : 0);
