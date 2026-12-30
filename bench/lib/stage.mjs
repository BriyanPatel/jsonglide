// One browser, one product, one file. Both products get the same Chrome, the same window, the same
// file from disk and the same mouse and wheel events, sent through the browser's own input path.
// Times on screen come from Chrome's trace: `Display::FrameDisplayed` is written each time the
// display really shows a new picture, for a page and for a canvas in a worker alike.

import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from '../../tests/e2e/node_modules/@playwright/test/index.mjs';
import { crack, crackRaised, root, work } from './places.mjs';

export const wait = (ms) => new Promise((go) => setTimeout(go, ms));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.ttf': 'font/ttf' };

function serve(folder, record) {
  const server = createServer((ask, answer) => {
    let path = normalize(decodeURIComponent(new URL(ask.url, 'http://x').pathname));
    // The same rule as the nginx.conf of JSON Crack: /editor is editor.html.
    let file = join(folder, path);
    if (existsSync(file + '.html')) file += '.html';
    else if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(folder) || !existsSync(file)) { answer.writeHead(404).end(); return; }
    answer.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    record?.(path, file);
    createReadStream(file).pipe(answer);
  });
  return new Promise((go) => server.listen(0, '127.0.0.1', () => go(server)));
}

const SIZE = { width: 1440, height: 900 };

// Runs in the page before anything else.
function prepare() {
  const input = () => { let i = document.getElementById('bench-file'); if (!i) { i = Object.assign(document.createElement('input'), { type: 'file', id: 'bench-file' }); i.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none'; document.body.append(i); } return i; };
  const next = () => new Promise(requestAnimationFrame);
  // Adds one dot of text to the picture being made now. Chrome then says when that picture was shown.
  const shown = (name) => new Promise((go) => {
    const dot = document.createElement('span');
    const id = `bench-${name}-${Math.random()}`;
    dot.setAttribute('elementtiming', id);
    dot.textContent = '.';
    dot.style.cssText = 'position:fixed;right:2px;bottom:0;font:8px sans-serif;color:#888;z-index:99999;pointer-events:none';
    const watch = new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.identifier === id) { watch.disconnect(); dot.remove(); go(e.presentationTime || e.renderTime); } });
    watch.observe({ type: 'element', buffered: true });
    document.body.append(dot);
  });
  const drop = () => {
    const data = new DataTransfer();
    data.items.add(input().files[0]);
    const send = (type, to) => to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: data }));
    return { data, send };
  };
  globalThis.bench = { input, next, shown, drop };
  if (location.pathname.includes('editor') || location.pathname.includes('widget')) {
    // As after the first visit: the advert is answered. Light theme, like the other product here.
    sessionStorage.setItem('editor_choice_shown', 'true');
    localStorage.setItem('config', JSON.stringify({ state: { darkmodeEnabled: false, liveTransformEnabled: true, gesturesEnabled: false, rulersEnabled: true }, version: 0 }));
  }
}

// Waits in the page of JSON Crack until every node is there, the spinner is gone and the canvas has
// been turned visible.
const openInCrack = async (expected) => {
  const { next, shown, drop } = bench;
  const { send } = drop();
  const space = () => document.querySelector('.jsoncrack-space');
  // The drop area of JSON Crack appears while a file is dragged over the page.
  send('dragenter', document.body);
  for (let i = 0; i < 60 && !document.querySelector('.mantine-Dropzone-root'); i++) await next();
  const zone = [...document.querySelectorAll('.mantine-Dropzone-root')].at(-1);
  await next(); await next();
  performance.mark('bench:start');
  const start = performance.now();
  // The moment the finished canvas is told to become visible. Its fade takes 120 ms from there.
  const count = () => document.querySelectorAll('.jsoncrack-canvas g[id*="node-"]').length;
  const ready = new Promise((go) => {
    let hidden = false;
    const watch = new MutationObserver(() => {
      if (space().style.opacity === '0') { hidden = true; return; }
      if (!hidden || count() !== expected) return;
      watch.disconnect();
      performance.mark('bench:shown');
      go(performance.now());
    });
    watch.observe(space(), { attributes: true, attributeFilter: ['style'] });
  });
  send('drop', zone);
  let refused;
  const no = new Promise((go) => { refused = setInterval(() => { if (document.querySelector('a[href*="data_limit"]')) go(-1); }, 50); });
  const when = await Promise.race([ready, no]);
  clearInterval(refused);
  if (when < 0) return { refused: true, ms: performance.now() - start };
  await new Promise((go) => setTimeout(go, 1500));
  return { logic: when - start, nodes: count(), lines: document.querySelectorAll('.jsoncrack-canvas path').length };
};

export const products = {
  atlas: { name: 'JSONGlide', folder: join(root, 'dist'), path: '/', button: null },
  blank: { name: 'an empty page', folder: join(root, 'bench/lib'), path: '/blank.html' },
  crack: { name: 'JSON Crack, as it comes (1,200 nodes)', folder: join(crack, 'apps/www/out'), path: '/editor' },
  raised: { name: 'JSON Crack, limit raised', folder: join(crackRaised, 'apps/www/out'), path: '/editor' },
};

export async function start(which, { headless = false, record = null } = {}) {
  const product = products[which];
  // `record` is told every file that is really asked for, by the page and by its workers.
  const server = await serve(product.folder, record);
  const home = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless, args: ['--window-size=1440,1000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion,MacWebContentsOcclusion'] });
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'no-preference' });
  // JSON Crack loads its text editor from unpkg.com. The same files come from the npm package here,
  // so no network speed is in the numbers. Everything else outside is refused.
  const outside = [];
  await context.route((url) => url.hostname !== '127.0.0.1', async (route) => {
    const url = new URL(route.request().url());
    const m = url.href.match(/^https:\/\/unpkg\.com\/monaco-editor@0\.55\.1\/(min\/.+)$/);
    if (m) { const file = join(work, 'monaco', m[1].split('?')[0]); record?.(url.pathname, file); await route.fulfill({ path: file, headers: { 'access-control-allow-origin': '*' } }); return; }
    if (/^(blob|data):/.test(url.href)) { await route.continue(); return; }
    outside.push(url.href);
    await route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e).slice(0, 300)));
  page.on('crash', () => { problems.push('the page crashed'); s_broke?.('the page crashed'); });
  // JSON Crack reports a layout that failed only in the console; its spinner then turns for ever.
  let s_broke;
  const broke = new Promise((go) => { s_broke = go; });
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('Layout Error')) { const why = m.text().split('\n')[0].slice(0, 200); problems.push(why); s_broke(why); } });
  const cdp = await context.newCDPSession(page);
  const root_cdp = await browser.newBrowserCDPSession();
  await page.addInitScript(prepare);
  await page.goto(home + product.path);

  const s = { which, product, browser, page, cdp, problems, outside, atlas: which === 'atlas' };
  if (s.atlas) await page.waitForFunction(() => document.body.dataset.ready === 'yes');
  else if (product.path === '/editor') {
    // Its own example is on screen and the text editor is there: the page is ready for a file.
    await page.waitForFunction(() => document.querySelector('.jsoncrack-space')?.style.opacity === '1' && document.querySelector('.monaco-editor .view-lines')?.textContent.length > 20);
  }
  await wait(1200);

  // ---- trace
  let events = [];
  // Pictures of the page are only recorded when its own session asks for the trace.
  let tracer = root_cdp;
  for (const c of [root_cdp, cdp]) c.on('Tracing.dataCollected', (d) => events.push(...d.value));
  s.trace = async (extra = []) => {
    events = [];
    tracer = extra.length ? cdp : root_cdp;
    await tracer.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-display.framedisplayed', 'blink.user_timing', ...extra], excludedCategories: ['*'] } });
  };
  s.stopTrace = async () => {
    const done = new Promise((go) => tracer.once('Tracing.tracingComplete', go));
    await tracer.send('Tracing.end');
    await done;
    const frames = events.filter((e) => e.name === 'Display::FrameDisplayed').map((e) => e.ts / 1000).sort((a, b) => a - b);
    const mark = (name) => events.filter((e) => e.name === name && (e.ph === 'R' || e.ph === 'I' || e.ph === 'i')).at(-1)?.ts / 1000;
    return { frames, mark, events };
  };

  // ---- opening a file
  s.open = async (path, expected, limit = 60000, film = false) => {
    await page.evaluate(() => { bench.input(); });
    await page.setInputFiles('#bench-file', path);
    await wait(150);
    await s.trace(film ? ['disabled-by-default-devtools.screenshot'] : []);
    const began = performance.now();
    const late = Promise.race([wait(limit).then(() => ({ timeout: true, ms: limit })), broke.then((why) => ({ failed: why, ms: performance.now() - began }))]);
    let answer;
    if (s.atlas) {
      answer = await Promise.race([late, page.evaluate(async () => {
        const { send } = bench.drop();
        atlas.ask({ t: 'log', on: true });
        await bench.next(); await bench.next();
        const took = atlas.next('took');
        performance.mark('bench:start');
        const start = performance.now();
        send('drop', document.body);
        const refused = new Promise((go) => { const look = setInterval(() => { if (document.body.dataset.state === 'refused' || document.getElementById('said').textContent.includes('The limit is')) { clearInterval(look); go(true); } }, 50); took.then(() => clearInterval(look)); });
        const ended = await Promise.race([took, refused]);
        if (ended === true || document.body.dataset.state !== 'map') return { refused: true, ms: performance.now() - start };
        const read = performance.now();
        await new Promise((go) => setTimeout(go, 1500));
        const drawn = atlas.next('log');
        atlas.ask({ t: 'log', on: false });
        const { frames, origin } = await drawn;
        // The worker has its own zero of time.
        const shift = origin - performance.timeOrigin;
        const map = frames.filter((f) => f.boxes > 0 && f.end + shift > start).map((f) => ({ end: f.end + shift - start, waiting: f.waiting, boxes: f.boxes, words: f.words, busy: f.busy }));
        return { read: read - start, worker: ended.ms, first: map[0]?.end, full: map.find((f) => !f.waiting)?.end, rest: map.find((f) => !f.waiting && !f.busy)?.end, stats: [...document.getElementById('stats').children].map((x) => x.textContent), boxes: map.at(-1)?.boxes, words: map.at(-1)?.words };
      })]);
    } else {
      answer = await Promise.race([late, page.evaluate(openInCrack, expected)]);
    }
    if (answer.timeout || answer.failed) return answer;
    const t = await s.stopTrace();
    const from = t.mark('bench:start');
    if (film) answer.film = t.events.filter((e) => e.name === 'Screenshot').map((e) => ({ ms: e.ts / 1000 - from, picture: e.args.snapshot })).sort((a, b) => a.ms - b.ms);
    if (s.atlas && !answer.refused) {
      // Drawn is not yet shown: take the first picture the display showed after that.
      const seen = (ms) => t.frames.find((f) => f >= from + ms) - from;
      answer.drawn = { first: answer.first, full: answer.full, rest: answer.rest };
      answer.first = seen(answer.first); answer.full = seen(answer.full); answer.rest = seen(answer.rest);
    } else if (!answer.refused) {
      const shown = t.mark('bench:shown');
      answer.first = t.frames.find((f) => f >= shown) - from;
      // Its canvas fades in for 120 ms; the last picture of the fade is the complete map.
      answer.full = answer.rest = t.frames.filter((f) => f <= from + answer.first + 140).at(-1) - from;
    }
    return answer;
  };

  // ---- the map area and the zoom, as each page has them
  s.area = () => page.evaluate((mine) => { const r = document.querySelector(mine ? '#map' : '.jsoncrack-space').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, s.atlas);
  s.zoom = () => page.evaluate(async (mine) => {
    if (!mine) return Number(document.querySelector('.react-zoomable-ui-inner-div').style.transform.match(/scale\(([^)]+)\)/)[1]);
    const w = atlas.next('where'); atlas.ask({ t: 'where', path: '$' }); return (await w).zoom;
  }, s.atlas);

  const mouse = (type, x, y, more) => cdp.send('Input.dispatchMouseEvent', { type, x, y, ...more }).catch(() => {});
  const pinch = async (factor, x, y, h) => {
    // Both read a wheel with the control key as a pinch, each with its own formula.
    const dy = s.atlas ? -Math.log(factor) / 0.01 : (1 - factor) * h / 5;
    return mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy, modifiers: 2 });
  };
  s.zoomTo = async (z, x, y) => {
    const { h } = await s.area();
    for (let i = 0; i < 400; i++) {
      const now = await s.zoom();
      if (Math.abs(now / z - 1) < 0.01) return now;
      await Promise.race([pinch(Math.max(0.75, Math.min(1.33, z / now)), x, y, h), wait(3000)]);
      await page.evaluate(() => bench.next());
    }
    return s.zoom();
  };

  // Moves the map for `seconds` along a path that depends on the clock only, so a slow page has to
  // cover the same distance in the same time. New input every 8 ms, like a good mouse.
  s.move = async (kind, seconds) => {
    const a = await s.area();
    const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
    await mouse('mouseMoved', cx, cy, { button: 'none' });
    if (kind === 'pan') await mouse('mousePressed', cx, cy, { button: 'left', buttons: 1, clickCount: 1 });
    if (s.atlas) await page.evaluate(() => atlas.ask({ t: 'log', on: true }));
    else await page.evaluate(() => { const list = globalThis.benchViews = []; const look = () => { const now = document.querySelector('.react-zoomable-ui-inner-div').style.transform; if (list.at(-1)?.[1] !== now) list.push([performance.now(), now]); globalThis.benchLook = requestAnimationFrame(look); }; look(); });
    await s.trace();
    const waiting = [];
    let was = 1;
    const begin = performance.now();
    await page.evaluate(() => { performance.mark('bench:start'); });
    for (let i = 1; ; i++) {
      const t = (performance.now() - begin) / 1000;
      if (t >= seconds) break;
      if (kind === 'pan') waiting.push(mouse('mouseMoved', cx + 300 * Math.sin(Math.PI * t), cy + 160 * Math.sin(Math.PI * 1.5 * t), { button: 'left', buttons: 1 }));
      else {
        // To four times the size (or a quarter of it) and back, twice.
        const now = Math.exp(Math.log(kind === 'zoom in' ? 4 : 0.25) * (1 - Math.cos(Math.PI * t)) / 2);
        waiting.push(pinch(now / was, cx, cy, a.h));
        was = now;
      }
      await wait(Math.max(0, begin + i * 8 - performance.now()));
    }
    await page.evaluate(() => { performance.mark('bench:end'); });
    // A page that is far behind may never answer for some of the input.
    const behind = await Promise.race([Promise.all(waiting).then(() => false), wait(20000).then(() => true)]);
    const t = await s.stopTrace();
    let own;
    if (s.atlas) own = await page.evaluate(async () => { const l = atlas.next('log'); atlas.ask({ t: 'log', on: false }); return (await l).frames; });
    else own = await page.evaluate(() => { cancelAnimationFrame(benchLook); return benchViews.length; });
    if (kind === 'pan') {
      // A drag that ends on a node counts as a click there in JSON Crack and opens a dialog over the
      // map. The time is taken already, so that click is swallowed.
      await page.evaluate(() => { const stop = (e) => e.stopImmediatePropagation(); addEventListener('click', stop, true); setTimeout(() => removeEventListener('click', stop, true), 600); });
      await Promise.race([mouse('mouseReleased', cx, cy, { button: 'left', clickCount: 1 }), wait(5000)]);
    }
    await wait(700);
    return { ...frameFacts(t.frames, t.mark('bench:start'), t.mark('bench:end')), inputs: waiting.length, behind, ...(s.atlas ? { views: own.length, boxes: middleOf(own.map((f) => f.boxes)), words: middleOf(own.map((f) => f.words)), work: middleOf(own.map((f) => f.work)), workMax: Math.max(...own.map((f) => f.work)) } : { views: own }) };
  };

  // How many cards can be seen now, so that no test moves over an empty place.
  s.inView = async () => {
    if (s.atlas) return page.evaluate(async () => { const { map } = await atlas.trial(3, () => ({ t: 'pan', dx: 0, dy: 0 })); return map.at(-1).words; });
    const n = await page.evaluate(() => { const a = document.querySelector('.jsoncrack-space').getBoundingClientRect(); let n = 0; for (const g of document.querySelectorAll('.jsoncrack-canvas g[id*="node-"]')) { const r = g.getBoundingClientRect(); if (r.right > a.left && r.left < a.right && r.bottom > a.top && r.top < a.bottom) n++; } return n; });
    return n;
  };
  // ---- search
  s.search = async (word) => {
    if (s.atlas) await page.click('#query');
    else { await page.click('[aria-label="search"]'); await page.waitForSelector('#search-node'); await page.click('#search-node'); }
    await wait(400);
    const found = page.evaluate(async (mine) => {
      const field = document.querySelector(mine ? '#query' : '#search-node');
      const start = await new Promise((go) => field.addEventListener('input', () => go(performance.now()), { once: true, capture: true }));
      const given = start + 60000;
      while (performance.now() < given) {
        await bench.next();
        const text = mine ? document.getElementById('found').textContent : document.querySelector('.highlight') && document.body.textContent.match(/\d+ \/ \d+/)?.[0];
        const none = mine ? text === 'Not found' : document.body.textContent.includes('No matches') && performance.now() - start > 5000;
        if (none) return { none: true };
        if (mine ? /^\d[\d,]* of/.test(text) : text) return { ms: await bench.shown('found') - start, text };
      }
      return { timeout: true };
    }, s.atlas);
    await wait(50);
    await cdp.send('Input.insertText', { text: word });
    return found;
  };

  // ---- memory: what macOS counts for every process of this Chrome (`footprint`)
  s.memory = async () => {
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    await wait(2500);
    const { processInfo } = await root_cdp.send('SystemInfo.getProcessInfo');
    const each = processInfo.map((p) => { const text = execFileSync('/usr/bin/footprint', ['-p', String(p.id)], { encoding: 'utf8' }); const [, n, unit] = text.match(/Footprint: ([\d.]+) (KB|MB|GB)/); return { type: p.type, mb: Number(n) * { KB: 1 / 1024, MB: 1, GB: 1024 }[unit] }; });
    const sum = (list) => list.reduce((a, p) => a + p.mb, 0);
    return { all: sum(each), page: Math.max(...each.filter((p) => p.type === 'renderer').map((p) => p.mb)), gpu: sum(each.filter((p) => p.type === 'GPU')) };
  };

  s.shot = (path, options = {}) => page.screenshot({ path, timeout: 120000, ...options });
  s.close = async () => {
    const pid = (await root_cdp.send('SystemInfo.getProcessInfo').catch(() => ({ processInfo: [] }))).processInfo.find((p) => p.type === 'browser')?.id;
    await Promise.race([browser.close().catch(() => {}), wait(8000)]);
    // A page stuck in its layout does not close by itself.
    try { if (pid) process.kill(pid, 'SIGKILL'); } catch { /* gone already */ }
    server.closeAllConnections();
    server.close();
  };
  return s;
}

export const middleOf = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };
export const at = (list, share) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(s.length * share) - 1)]; };

// Pictures shown between two moments. The display makes room for one every 16.67 ms; a gap of
// 50 ms means two were left out. The time before the first and after the last picture counts too.
export function frameFacts(all, from, to) {
  const beat = 1000 / 60;
  const inside = all.filter((t) => t >= from && t <= to);
  const gaps = [];
  for (let i = 1; i < inside.length; i++) gaps.push(inside[i] - inside[i - 1]);
  const edges = inside.length ? [inside[0] - from, to - inside.at(-1)] : [to - from];
  const due = [...gaps, ...edges.filter((g) => g > beat * 1.5)].reduce((n, g) => n + Math.max(1, Math.round(g / beat)), 0);
  const shown = gaps.length;
  const whole = [...gaps, ...edges.filter((g) => g > beat * 1.5)];
  return { seconds: (to - from) / 1000, shown: inside.length, perSecond: inside.length / ((to - from) / 1000), median: middleOf(whole), p95: at(whole, 0.95), worst: Math.max(...whole), dropped: Math.max(0, 1 - shown / Math.max(1, due)) };
}
