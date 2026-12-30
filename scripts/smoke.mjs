// Uses dist/index.html with real mouse and key events, checks what happens and takes the pictures
// in docs/screenshots.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { META, SHIFT, click, close, dialogs, downloads, faults, inWorker, js, key, load, media, mouse, placeOf, press, root, sample, seen, send, shot, tap, until, view, wait, write } from './browser.mjs';

// Only the map: Chrome smooths the corners of the bars around it a little differently now and then.
const picture = async () => {
  const [y, height] = await js("const top = document.querySelector('.bar').getBoundingClientRect().bottom; return [top, document.querySelector('.foot').getBoundingClientRect().top - top]");
  return (await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y, width: 1440, height, scale: 1 } })).data;
};
let passed = 0;
const failed = [];
const check = async (name, run) => {
  try {
    const wrong = await run();
    if (wrong !== undefined && wrong !== true) throw new Error(`got ${JSON.stringify(wrong)}`);
    passed++;
    console.log(`ok    ${name}`);
  } catch (error) { failed.push(name); console.log(`FAIL  ${name}: ${error.message}`); }
};
const same = (a, b) => (JSON.stringify(a) === JSON.stringify(b) ? true : a);

try {
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await load();
  await wait(1000);
  await shot('empty-light');
  await check('opens from disk', async () => same(await js('return location.protocol'), 'file:'));

  await sample('voyage');
  await shot('map-light');
  await check('a sample becomes a map', async () => (await seen('stats')).includes('28 cards') || seen('stats'));

  await press('#toggle-source');
  await check('search flies to the result', async () => {
    await press('#query');
    await write('Tomasz');
    await until("$('found').textContent === '1 of 1'", 'the result');
    await wait(900);
    return same(await js("return $('crumbs').textContent"), '$/crew/officers/[1]/name');
  });
  await shot('search-light');
  await check('arrow keys walk the map', async () => {
    await key('ArrowDown');
    await key('ArrowDown');
    await until("$('crumbs').textContent.endsWith('rank')", 'the next row');
  });
  await check('Enter edits a value and the source follows', async () => {
    await key('Enter');
    await until("!$('inline').hidden", 'the editor');
    await write('first "mate"');
    await wait(150);
    await shot('edit-light');
    await key('Enter');
    await until("$('code').textContent.includes('\"rank\": \"first \\\\\"mate\\\\\"\"')", 'the new text');
    await js("JSON.parse($('code').textContent)");
  });
  await check('undo and redo', async () => {
    await key('z', META);
    await until("$('code').textContent.includes('\"rank\": \"chief mate\"')", 'undo');
    await key('z', META | SHIFT);
    await until("$('code').textContent.includes('first \\\\\"mate')", 'redo');
    await key('z', META);
    await until("$('code').textContent.includes('\"rank\": \"chief mate\"')", 'undo');
  });
  await check('an invalid value is refused', async () => {
    await key('Enter');
    await until("!$('inline').hidden", 'the editor');
    await js("$('inline').elements.as.value = 'json'");
    await write('01');
    await key('Enter');
    await until("$('inline-error').textContent !== ''", 'the message');
    await key('Escape');
    return same(await js("return [$('inline').hidden, $('code').textContent.includes('chief mate')]"), [true, true]);
  });
  await check('a click in the source selects on the map', async () => {
    await js("const n = $('code').firstChild; const r = document.createRange(); const i = n.data.indexOf('Rotterdam'); r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getBoundingClientRect(); window.spot = [b.x + 1, b.y + 6]");
    await click(...await js('return window.spot'));
    await until("$('crumbs').textContent === '$/route/[2]/name'", 'the selection');
  });
  await check('Space folds the selected branch', async () => {
    await placeOf('$.crew');
    await js("$('map').focus()");
    await key(' ');
    await until("/^\\d+ of 28 cards/.test($('stats').textContent)", 'fewer cards');
    await key(' ');
    await until("$('stats').textContent.startsWith('28 cards')", 'all cards');
  });
  await check('text that breaks the JSON keeps the last map and says where', async () => {
    await js("$('code').focus(); getSelection().collapse($('code').firstChild, 1)");
    await write('oops');
    await until("!$('notice').hidden", 'the notice');
    await wait(300);
    await shot('typing-error-light');
    const place = await seen('notice-place');
    await key('z', META);
    await until("$('notice').hidden", 'a valid text');
    return place.startsWith('Line 1, column 2') || place;
  });
  await check('copies the path', async () => {
    await js("window.copied = null; navigator.clipboard.write = async (items) => { window.copied = await (await items[0].getType('text/plain')).text(); }");
    await placeOf('$.vessel.holds[1].name');
    await press('#copy-path');
    await until('window.copied !== null', 'the copy');
    return same(await js('return window.copied'), '$.vessel.holds[1].name');
  });

  const files = async (what, name) => {
    await js(`document.querySelector('[data-save="${what}"]').disabled = false; document.querySelector('[data-save="${what}"]').click()`);
    for (let i = 0; i < 150 && !existsSync(join(downloads, name)); i++) await wait(60);
    await wait(150);
    return readFileSync(join(downloads, name));
  };
  await check('saves the same bytes as JSON', async () => same((await files('json', 'voyage.json')).toString(), await js("return $('code').textContent")));
  await check('saves an SVG', async () => {
    const svg = (await files('svg', 'voyage.svg')).toString();
    writeFileSync(join(root, 'build/voyage.svg'), svg);
    const parsed = await js(`const d = new DOMParser().parseFromString(${JSON.stringify(svg)}, 'image/svg+xml'); return [d.querySelector('parsererror') === null, d.documentElement.localName]`);
    return same([...parsed, svg.includes('Tomasz Zieliński')], [true, 'svg', true]);
  });
  await check('saves a PNG', async () => {
    const png = await files('png-all', 'voyage.png');
    writeFileSync(join(root, 'build/voyage.png'), png);
    return same([png.subarray(1, 4).toString(), png.readUInt32BE(16) > 2000], ['PNG', true]);
  });

  await load();
  await sample('broken');
  await shot('error-light');
  await check('a broken file says what and where', async () => same(await seen('refused-place'), 'Line 5, column 34 of broken.json'));
  await press('#refused-go');
  await check('fixing it in the source brings the map', async () => {
    await wait(400);
    await write(',');
    await until("document.body.dataset.state === 'map'", 'the map');
  });

  await media(true, false);
  await load();
  await wait(1000);
  await check('leaving with unsaved changes asks first', async () => dialogs.includes('beforeunload'));
  await shot('empty-dark');
  await sample('tricky');
  await placeOf('$["big numbers"].id');
  await shot('tricky-dark');
  await sample('large');
  await wait(600);
  await js("document.activeElement.blur()");
  await shot('busy-far-dark');
  await check('63,000 cards load', async () => (await seen('stats')).startsWith('62,999 cards') || seen('stats'));
  await check('a drag moves the map and glides', async () => {
    const before = await picture();
    await mouse('mousePressed', 700, 450, { clickCount: 1 });
    for (let i = 1; i < 12; i++) { await mouse('mouseMoved', 700 - i * 14, 450 - i * 4); await wait(8); }
    await mouse('mouseReleased', 546, 406, { clickCount: 1 });
    const released = await picture();
    await wait(250);
    return before !== released && released !== await picture();
  });
  await js("atlas.ask({ t: 'fit' }); await new Promise((r) => setTimeout(r, 900)); atlas.ask({ t: 'zoom', by: 14, x: 500, y: 300, smooth: true })");
  await wait(1200);
  await shot('busy-near-dark');
  await press('#query');
  await write('kettle');
  await until("/of 1,\\d{3}/.test($('found').textContent)", 'many results');
  await key('Enter');
  await wait(1500);
  await shot('busy-search-dark');
  await check('the source of a large file shows only the rows in view', async () => {
    await wait(300);
    const n = await js("return $('lines').childElementCount");
    return (n > 20 && n < 200) || n;
  });
  await media(false, true);
  await js("$('query').value = ''; $('query').dispatchEvent(new Event('input'))");
  await wait(400);
  await js("atlas.ask({ t: 'fit' })");
  await wait(300);
  await shot('busy-far-light');

  await check('a dropped file opens', async () => {
    await js("const d = new DataTransfer(); d.items.add(new File(['[1, {\"dropped\": true}]'], 'dropped.json')); dispatchEvent(new DragEvent('drop', { dataTransfer: d, cancelable: true }))");
    await until("$('name').textContent === 'dropped.json' && $('stats').textContent.startsWith('2 cards')", 'the file');
  });
  await check('pasted text opens', async () => {
    await js("$('map').focus(); const d = new DataTransfer(); d.setData('text/plain', '{\"pasted\": [1, 2]}'); $('map').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }))");
    await until("$('name').textContent === 'pasted.json' && $('stats').textContent.startsWith('2 cards')", 'the text');
  });
  await check('a drag on the overview moves the map', async () => {
    await sample('large');
    await js("window.views = 0; atlas.ask({ t: 'scale', z: 1 }); await new Promise((r) => setTimeout(r, 700))");
    const box = await js("const r = $('mini').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]");
    const before = [await seen('percent'), await picture()];
    await mouse('mousePressed', box[0] + 40, box[1] + 50, { clickCount: 1 });
    await mouse('mouseMoved', box[0] + 90, box[1] + 70);
    await mouse('mouseReleased', box[0] + 90, box[1] + 70, { clickCount: 1 });
    await wait(300);
    const after = [await seen('percent'), await picture()];
    return before[0] === after[0] && before[1] !== after[1];
  });
  await check('the keyboard alone reaches everything in the bar', async () => {
    await js("document.activeElement.blur()");
    const met = [];
    for (let i = 0; i < 30; i++) { await key('Tab'); met.push(await js("return document.activeElement.id")); }
    return same(['toggle-source', 'query', 'scope', 'open', 'arrange', 'save', 'theme', 'help'].filter((id) => !met.includes(id)), []);
  });
  await check('the list of keys opens and closes', async () => {
    await js("$('map').focus()");
    await key('?');
    await until("$('keys').open", 'the list');
    await wait(300);
    await shot('keys-light');
    await key('Escape');
    await until("!$('keys').open", 'the end of the list');
  });
  await check('the theme button changes the theme', async () => {
    const before = await js('return document.documentElement.dataset.theme');
    await press('#theme');
    const after = await js('return document.documentElement.dataset.theme');
    await press('#theme');
    return before !== after;
  });

  await check('the overview leaves with the whole map in view and comes back closer up', async () => {
    const there = () => js("return getComputedStyle($('mini')).visibility + getComputedStyle($('mini')).opacity");
    await sample('voyage');
    const whole = await there();
    await js("atlas.ask({ t: 'scale', z: 1.5 }); await new Promise((r) => setTimeout(r, 900))");
    return same([whole, await there()], ['hidden0', 'visible1']);
  });

  await media(false, false);
  await view(390, 844, 3, true);
  await load();
  await wait(300);
  await shot('phone-empty');
  await tap('[data-sample=voyage]');
  await until("document.body.dataset.state === 'map'", 'the map');
  await wait(900);
  await shot('phone-whole');
  await check('on a phone the menu folds the map', async () => {
    await tap('#more');
    await wait(500);
    await shot('phone-menu');
    await tap('#more-menu [data-to=arrange]');
    await wait(400);
    await shot('phone-arrange');
    await tap('#more-menu [data-act=fold-all]');
    await until("$('stats').textContent.startsWith('6 of 28 cards')", 'fewer cards');
    await tap('#more');
    await wait(500);
    await tap('#more-menu [data-to=arrange]');
    await wait(400);
    await tap('#more-menu [data-act=unfold-all]');
    await until("$('stats').textContent.startsWith('28 cards')", 'all cards');
    await wait(900);
  });
  await placeOf('$.crew.officers[0].rank');
  await shot('phone-map');
  await check('on a phone a search has its own row', async () => {
    await tap('#query');
    await write('name');
    // The first result is the one after the selection.
    await until("/^\\d+ of 10$/.test($('found').textContent)", 'the results');
    const first = await seen('found');
    await tap('#next');
    await until(`$('found').textContent !== '${first}'`, 'the next result');
    await js('document.activeElement.blur()');
    await wait(900);
    await shot('phone-search');
  });
  await tap('#edit');
  await wait(400);
  await shot('phone-edit');
  await tap('#inline-cancel');
  await tap('#toggle-source');
  await wait(400);
  await shot('phone-source');
  await tap('#to-map');
  await view(844, 390, 3, true);
  await wait(900);
  await shot('phone-side');
  await check('a phone on its side has the menu too', async () => {
    await tap('#more');
    await wait(400);
    await shot('phone-side-menu');
    const open = await js("return $('more-menu').matches(':popover-open')");
    await key('Escape');
    return open;
  });
  await view(390, 844, 3, true);
  await load();
  await tap('[data-sample=large]');
  await until("$('stats').textContent.startsWith('62,999 cards')", 'the large map');
  await wait(900);
  await tap('#more');
  await wait(500);
  await tap('#more-menu [data-act=theme]');
  await wait(300);
  await shot('phone-menu-dark');
  await tap('#more-menu [data-act=theme]');
  // Trouble on purpose, through the browser's own drawing call, so the page needs no test code.
  await media(false, false);
  await view(1440, 900);
  await load();
  await sample('voyage');
  await inWorker(`{ const p = WebGL2RenderingContext.prototype, draw = p.drawArraysInstanced;
    p.drawArraysInstanced = function (...a) { globalThis.gl = this; if (globalThis.trap) { globalThis.trap = false; throw new WebAssembly.RuntimeError('on purpose'); } return draw.apply(this, a); }; }`);
  const move = () => js("atlas.ask({ t: 'zoom', by: 1.05, x: 500, y: 400, smooth: true })");
  await move();
  await wait(700);
  await check('the map comes back when the graphics card was taken away', async () => {
    // The browser goes on showing the last picture, so only a map that moves and comes back proves it.
    const fit = async () => { await js("atlas.ask({ t: 'fit' })"); await wait(1500); return picture(); };
    const before = await fit();
    await inWorker("globalThis.lose = gl.getExtension('WEBGL_lose_context'); lose.loseContext()");
    await wait(300);
    if (!await inWorker('gl.isContextLost()')) return 'the context was not lost';
    await inWorker('lose.restoreContext()');
    await wait(500);
    await move();
    await wait(1200);
    const moved = await picture();
    return moved !== before && await fit() === before;
  });
  await check('changes can still be saved after the core stopped', async () => {
    await placeOf('$.vessel.name');
    await js("atlas.ask({ t: 'edit' })");
    await wait(400);
    await write('Changed name');
    await key('Enter');
    await wait(500);
    const text = await js("return $('code').textContent");
    await inWorker('globalThis.trap = true');
    await move();
    await until("!$('refused-save').hidden", 'the offer to save');
    await wait(300);
    await shot('stopped-light');
    await press('#refused-save');
    // The browser writes over the file of the same name saved earlier.
    await wait(1000);
    const saved = readFileSync(join(downloads, 'voyage.json'), 'utf8');
    const said = faults.splice(0);
    if (said.length !== 1 || !said[0].includes('on purpose')) return said;
    return text.includes('Changed name') && same(saved, text);
  });
  await check('another file opens after that', async () => { await sample('voyage'); return (await seen('stats')).includes('28 cards') || seen('stats'); });
  await check('no errors on the console', async () => (faults.length ? faults : true));
} catch (error) {
  failed.push('run');
  console.log(`FAIL  the run stopped: ${error.stack}`);
  await shot('../../build/stopped').catch(() => {});
} finally {
  await close();
}
console.log(`${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
