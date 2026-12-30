// Runs the core and the drawing away from the page, so reading, searching and moving a large map
// never hold up the interface.

import { Engine, NONE } from './engine.js';
import { Gpu } from './gpu.js';
import { places, slide } from './guest.js';
import { Jobs } from './jobs.js';
import { Words } from './words.js';

const STEP = 3_000_000;          // bytes read before the page gets a turn
const FIND_STEP = 120_000;       // values searched per turn
const EDITABLE = 200_000;        // bytes: up to here the panel is an editor
const MARGIN = 9;               // CSS pixels around the map in the overview
const PREVIEW = 40_000;          // bytes of a value sent for reading
const LAST_STYLE = 31;           // see drawMini
const FADE = 160;                // milliseconds the overview takes to come and go
const FINGER = 10;               // CSS pixels a finger may miss a small target by

let engine, gpu, words, wasmBytes;
let home = null;                 // the core with the open document while a tool shows one of its own
let homeOf = null;               // for each value of that one the value of the open document, or NONE
let size = { w: 1, h: 1, dpr: 1 };
let mini = null;                 // where the overview sits, in CSS pixels
let miniStale = true;
let miniShare = 0;               // how much of the overview is there, 0 to 1
let miniWanted = false, miniAt = 0;
let miniHeld = false;            // a hand is on it
let fitting = false;             // the camera is on its way to the whole map
let theme, calm = false;
let frameAsked = false;
let lastZoom = 0, zoomMovedAt = 0;
let hover = null;
let load = 0;                    // number of the current read, so a newer one replaces it
let finding = 0;
let following = -1;              // value whose place the page wants with each frame
let wrap = 0;
let sent = '';
let dead = false;
let log = null;
let stirred = 0;                 // when a hand last moved the map
let reading = false;             // a text is being read in slices
let drawing = false;             // a picture is being made with the camera of the map
let behind = false;              // another view covers the map, so no frame is needed
const later = [];                // messages that wait for one of the two
// These work on the whole text, so they wait until it is read. Moving and searching go on.
const WHOLE = new Set(['type', 'put', 'edit', 'history', 'reshape', 'export', 'copy']);

// A byte order mark is part of the file, so it must not vanish on the way.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

const say = (t, data = {}, move = []) => postMessage({ t, ...data }, move);
const breathe = () => new Promise((go) => { const c = new MessageChannel(); c.port1.onmessage = () => go(); c.port2.postMessage(0); });

const jobs = new Jobs({ say, breathe, engine: () => home ?? engine, map: () => engine, core: () => Engine.start(wasmBytes), show, back, marked: () => { miniStale = true; wake(); say('marked'); } });

function wake() {
  if (frameAsked || !gpu || dead || drawing || behind) return;
  frameAsked = true;
  requestAnimationFrame(guarded(frame));
}

// A trap in the core ends that core, not the page: start a new one and say so.
function guarded(run) {
  return (...args) => {
    const fail = (error) => {
      if (!(error instanceof WebAssembly.RuntimeError) && !/memory/i.test(String(error?.message))) { say('fault', { text: String(error?.stack ?? error) }); return; }
      console.error(error);
      load++;
      finding++;
      reading = drawing = false;
      drop();
      jobs.end('crash');
      if (home) { back(true); say('note', { text: `The map of this tool ran into a problem: ${error.message}` }); return; }
      const kept = rescue();
      restart().then(() => say('crash', { text: String(error.message), kept }));
    };
    try { const r = run(...args); return r?.catch ? r.catch(fail) : r; } catch (error) { fail(error); }
  };
}

// The memory of a core that stopped can still be read, so the text in it is not lost.
function rescue() {
  try { return new Blob([engine.source(0, engine.facts().bytes)], { type: 'application/json' }); } catch { return null; }
}

async function restart() {
  engine = settle(await Engine.start(wasmBytes));
  words.letters = (id, role) => engine.letters(id, role);
  words.reset();
  miniStale = true;
  wake();
}

function settle(core) {
  core.camera(0, size.w, size.h, size.dpr);
  core.camera(11, size.cover, size.low);
  core.camera(8, calm ? 1 : 0);
  return core;
}

// ---- the document of a tool, see guest.js

// Shows JSON made by a tool. What it shares with the map there now slides to its new place.
async function show(json, { home: of = null, places: pairs = null } = {}, turn) {
  const guest = settle(await Engine.start(wasmBytes));
  guest.read(json, true);
  for (let share = 0; share < 2;) {
    share = guest.readOn(STEP, performance.now());
    if (share === 3) throw new Error(guest.fault());
    await turn(Math.min(share, 1));
  }
  while (drawing) await turn();
  if (pairs?.length) places(guest, pairs);
  const was = home && homeOf && turned(homeOf, home.facts().values);
  if (of && (was || !home)) slide(engine, guest, (v) => (was && of[v] !== NONE ? was[of[v]] : of[v]));
  home ??= engine;
  homeOf = of;
  swap(guest);
  fitting = true;
  engine.camera(6);
  say('document', { how: 'guest', facts: engine.facts() });
  tellSelection();
}

// Puts the open document back on the map. `quiet` when another one is on its way.
function back(quiet) {
  if (!home) return;
  if (!quiet && homeOf) {
    const at = turned(homeOf, home.facts().values);
    slide(engine, home, (v) => at[v]);
    fitting = true;
    home.camera(6);
  }
  const core = settle(home);
  home = homeOf = null;
  swap(core);
  tellDocument('back');
  tellSelection();
}

const turned = (of, size) => { const at = new Uint32Array(size).fill(NONE); of.forEach((v, i) => { if (v !== NONE) at[v] = i; }); return at; };

function swap(core) {
  engine = core;
  finding++;
  following = -1;
  words.reset();
  miniStale = true;
  if (query.text) search(query.text, query.scope, false);
  wake();
}

function frame(now) {
  frameAsked = false;
  if (dead || drawing) return;
  const started = log && performance.now();
  if (hover) {
    const p = engine.probe(hover.x, hover.y, true);
    if (p.changed) say('cursor', { part: p.part });
    hover = null;
  }
  const f = engine.frame(now);
  if (f.z !== lastZoom) { zoomMovedAt = now; lastZoom = f.z; }
  const resting = now - zoomMovedAt > 90;
  const w = Math.round(size.w * size.dpr), h = Math.round(size.h * size.dpr);
  gpu.fill(gpu.boxes, f.boxes, f.boxCount);
  // Asking for letters can move the core's memory, so the runs are copied first.
  const runs = f.runs.slice(), ids = f.ids.slice();
  const waiting = words.compose(runs, ids, f.runCount, resting, f.busy ? 3.5 : 7, now);
  gpu.begin(w, h);
  gpu.drawBoxes(gpu.boxes);
  gpu.drawText();
  const fading = moveMini(f, now);
  if (miniShare > 0) drawMini(f);
  const line = `${f.z.toFixed(4)}|${f.fit.toFixed(4)}`;
  if (line !== sent) { sent = line; say('view', { zoom: f.z, fit: f.fit }); }
  if (following >= 0) say('place', { value: following, rect: engine.rect(following) });
  if (log) { const end = performance.now(); log.push({ at: now, end, work: end - started, boxes: f.boxCount, words: f.runCount, waiting, busy: f.busy }); }
  // A little longer than the last move, or a message that comes just late would cost a frame.
  if (f.busy || waiting || !resting || fading || now - stirred < 120) wake();
}

// With the whole map in view the overview shows nothing new and only covers cards, so it leaves.
// It comes back when a part is outside, but not on the way to the whole map. True while it fades.
function moveMini(f, now) {
  if (!f.busy) fitting = false;
  const hw = size.w / 2 / f.z, hh = size.h / 2 / f.z, slack = 1 / f.z;
  const outside = f.x - hw > slack || f.y - hh > slack || f.x + hw < f.w - slack || f.y + hh < f.h - slack;
  const wanted = mini !== null && (miniHeld || (outside && (miniWanted || !fitting)));
  if (wanted !== miniWanted) { miniWanted = wanted; miniAt = now; say('overview', { shown: wanted }); }
  if (!mini) { miniShare = 0; return false; }
  const goal = wanted ? 1 : 0;
  const step = calm ? 1 : Math.max(0, Math.min(now - miniAt, 34)) / FADE;
  miniAt = now;
  miniShare = miniShare < goal ? Math.min(goal, miniShare + step) : Math.max(goal, miniShare - step);
  return miniShare !== goal;
}

function drawMini(f) {
  const d = size.dpr;
  const x = Math.round(mini.x * d), y = Math.round(mini.y * d), w = Math.round(mini.w * d), h = Math.round(mini.h * d);
  const m = Math.round(MARGIN * d);
  if (miniStale) {
    const o = engine.overview(w - m * 2, h - m * 2);
    gpu.fill(gpu.small, o.boxes, o.count);
    miniStale = false;
  }
  const gl = gpu.gl;
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(x, gpu.h - y - h, w, h);
  // The colours carry their own opacity, so fading the overview is fading its colours. The ground
  // goes into the last place of the palette, which the core does not use.
  const share = miniShare * miniShare * (3 - 2 * miniShare);
  const colours = gpu.palette;
  gpu.palette = colours.map((v) => v * share);
  gpu.palette.set([...theme.miniGround.slice(0, 3), 1].map((v) => v * share), LAST_STYLE * 8);
  gpu.fill(gpu.boxes, new Float32Array([x, y, w, h, 0, LAST_STYLE, 1, 0]), 1);
  gpu.drawBoxes(gpu.boxes);
  gpu.drawBoxes(gpu.small, x + m, y + m);
  // The part of the map in view.
  const s = Math.min((w - m * 2) / f.w, (h - m * 2) / f.h);
  const cx = x + w / 2 + (f.x - f.w / 2) * s, cy = y + h / 2 + (f.y - f.h / 2) * s;
  const vw = Math.max(size.w / f.z * s, 6 * d), vh = Math.max(size.h / f.z * s, 6 * d);
  // Kept inside the box, so its edges stay in sight when the view is larger than the map.
  const within = (v, a, b) => Math.max(a + 2 * d, Math.min(v, b - 2 * d));
  const l = within(cx - vw / 2, x, x + w), r = within(cx + vw / 2, x, x + w), t = within(cy - vh / 2, y, y + h), b = within(cy + vh / 2, y, y + h);
  gpu.fill(gpu.boxes, new Float32Array([l, t, r - l, b - t, 2 * d, 25, 1, 1.5 * d]), 1);
  gpu.drawBoxes(gpu.boxes);
  gpu.palette = colours;
  gl.disable(gl.SCISSOR_TEST);
}

function miniToMap(x, y) {
  const f = engine.frame(performance.now());
  const s = Math.min((mini.w - MARGIN * 2) / f.w, (mini.h - MARGIN * 2) / f.h);
  return { x: (x - mini.w / 2) / s + f.w / 2, y: (y - mini.h / 2) / s + f.h / 2, z: f.z };
}

// A line break made of a lone carriage return cannot be shown in an editor as it is.
const canEdit = (facts) => facts.bytes <= EDITABLE && !facts.spoiled && !/\r(?!\n)/.test(engine.sourceText(0, facts.bytes));

// Sends what the page shows about the document. `text` goes along when the panel must change.
function tellDocument(how, withText) {
  if (how !== 'wrap' && how !== 'back') jobs.end('changed');
  const facts = engine.facts();
  const editable = canEdit(facts);
  if (facts.lines && facts.ready) facts.items = engine.value(0).members;
  facts.rows = engine.rows(editable ? 0 : wrap || 120);
  const message = { how, facts, editable, wrap: editable ? 0 : wrap || 120 };
  if (withText && editable) message.text = engine.sourceText(0, facts.bytes);
  if (facts.broken) message.fault = describeFault(facts);
  say('document', message);
}

function describeFault(facts) {
  const row = engine.rowOf(facts.byte);
  const from = Math.max(0, row - 2), to = Math.min(facts.rows, row + 3);
  const spans = engine.rowSpans(from, to);
  const lines = [];
  for (let i = 0; i < to - from; i++) {
    const a = spans[i * 3], b = spans[i * 3 + 1];
    // Of a very long line only the part around the fault is shown.
    const left = i === row - from ? Math.max(a, facts.byte - 60) : a;
    const text = engine.sourceText(left, Math.min(b, left + 160));
    const mark = i === row - from ? engine.sourceText(left, Math.min(facts.byte, b)).length : -1;
    lines.push({ line: spans[i * 3 + 2], text, mark, cut: left > a });
  }
  const column = engine.sourceText(engine.rowSpans(row, row + 1)[0], facts.byte).length;
  return { message: engine.fault(), line: facts.line, column: facts.column, row, at: column, lines };
}

async function readAll(how, withText) {
  const me = ++load;
  reading = true;
  finding++;
  const started = performance.now();
  let told = 0;
  for (;;) {
    const share = engine.readOn(STEP, performance.now());
    if (share >= 2) {
      words.reset();
      miniStale = true;
      tellDocument(how, withText);
      tellSelection();
      if (share === 2 && query.text) search(query.text, query.scope, false);
      say('took', { ms: performance.now() - started });
      wake();
      reading = false;
      takeUp();
      return;
    }
    const now = performance.now();
    if (now - started > 120 && now - told > 60) { told = now; say('reading', { share }); }
    await breathe();
    if (me !== load) return;
  }
}

let query = { text: '', scope: 0 };

async function search(text, scope, go) {
  const me = ++finding;
  query = { text, scope };
  if (!engine.facts().ready) return;
  // A path is an address, not a word to look for. But `$ref` and `$5` are words, and so is any
  // path that leads nowhere.
  const address = text.trim();
  const value = address.startsWith('$') ? engine.resolve(address) : -1;
  if (value >= 0) {
    engine.find('', 0);
    if (go) { engine.select(value, 2); tellSelection(true); tellCounts(); miniStale = true; }
    say('found', { count: 1, at: 0, done: 1, path: true });
    wake();
    return;
  }
  const like = /^\$\s*(\.|\[|$)/.test(address);
  engine.find(text, scope);
  let gone = !go, told = 0;
  for (;;) {
    // As much as fits in half a frame. One step a turn would tie the search to a slow graphics card.
    const pause = performance.now() + 8;
    let done;
    do done = engine.findOn(FIND_STEP); while (!done && performance.now() < pause);
    const facts = engine.facts();
    if (!gone && facts.hits > 0 && done) { gone = true; engine.hit(2); miniStale = true; tellSelection(true); tellCounts(); }
    const now = performance.now();
    if (done || now - told > 50) {
      told = now;
      const after = engine.facts();
      say('found', { count: after.hits, at: after.hit, done: text ? after.searched : 1, path: like && after.hits === 0 });
      wake();
    }
    if (done) return;
    await breathe();
    if (me !== finding) return;
  }
}

const lineOf = (byte) => { const row = engine.rowOf(byte); return engine.rowSpans(row, row + 1)[2]; };

function tellSelection(show = false) {
  const value = engine.facts().selection;
  if (value < 0) { say('selection', { value: -1 }); return; }
  const v = engine.value(value);
  const { broken, lines } = engine.facts();
  const crumbs = [];
  for (let at = value; at >= 0 && crumbs.length < 40;) {
    const step = engine.value(at);
    crumbs.unshift({ value: at, label: at === 0 ? '$' : step.keyEnd > step.keyStart ? engine.letters(at, 2) : lines && step.parent === 0 && !broken ? `Line ${lineOf(step.start).toLocaleString('en-GB')}` : `[${step.ordinal}]` });
    at = step.parent;
  }
  const isText = v.type === 4;
  const raw = engine.raw(value, PREVIEW);
  // While the text is broken the map shows an older one, so there is no place to point at.
  const from = v.keyEnd > v.keyStart ? v.keyStart : v.start;
  const a = engine.rowOf(from), b = engine.rowOf(v.end - 1);
  const spanA = engine.rowSpans(a, a + 1)[0], spanB = engine.rowSpans(b, b + 1)[0];
  say('selection', {
    value, ...v, crumbs, show, path: engine.path(value),
    raw, plain: isText && v.end - v.start < PREVIEW ? engine.plain(value).text : null, cut: v.end - v.start > PREVIEW,
    source: broken ? null : { row: a, from: engine.sourceText(spanA, from).length, lastRow: b, to: engine.sourceText(spanB, v.end).length },
  });
}

function sendRows({ from, to, seq }) {
  const spans = engine.rowSpans(from, to);
  const count = spans.length / 3;
  const rows = [];
  if (count) {
    const tokens = engine.tokens(spans[0], spans[(count - 1) * 3 + 1]);
    const { wrong } = engine.facts();
    let t = 0;
    for (let i = 0; i < count; i++) {
      const a = spans[i * 3], b = spans[i * 3 + 1];
      const bytes = engine.source(a, b);
      const text = decoder.decode(bytes);
      const plain = text.length === bytes.length;
      const at = (byte) => plain ? byte - a : decoder.decode(bytes.subarray(0, byte - a)).length;
      const marks = [];
      while (t > 0 && tokens[(t - 1) * 3 + 1] > a) t--;
      while (t * 3 < tokens.length && tokens[t * 3 + 1] <= a) t++;
      for (let k = t; k * 3 < tokens.length && tokens[k * 3] < b; k++) {
        const s = Math.max(tokens[k * 3], a), e = Math.min(tokens[k * 3 + 1], b);
        if (e > s) marks.push(at(s), at(e), tokens[k * 3 + 2]);
      }
      const line = spans[i * 3 + 2];
      rows.push({ line, text, marks, bad: wrong > 0 && engine.isWrong(line) });
    }
  }
  say('rows', { from, rows, seq });
}

// A finger is wider than the button that folds a card, so near it counts too.
function under(x, y, finger) {
  const p = engine.probe(x, y, true);
  if (!finger || p.part === 3) return p;
  const r = Math.min(FINGER, FINGER * 1.4 * engine.frame(performance.now()).z);
  for (let k = 0; k < 8; k++) {
    const near = engine.probe(x + r * Math.cos(k * Math.PI / 4), y + r * Math.sin(k * Math.PI / 4), false);
    if (near.part === 3) return near;
  }
  return p;
}

function tapped({ x, y, twice, plus, finger }) {
  const p = under(x, y, finger);
  if (p.part === 3) {
    engine.fold(0, p.value);
    miniStale = true;
    tellSelection();
    tellCounts();
  } else if (p.part === 4) {
    engine.fold(1, p.value);
    miniStale = true;
    tellCounts();
  } else if (p.part === 5) {
    // A group of lines is no value, so all it can do is open and close.
    if (!twice) { engine.fold(3, p.card); miniStale = true; tellSelection(); tellCounts(); }
  } else if (p.part === 0) {
    if (!twice) { engine.select(-1, 0); tellSelection(); }
    else if (finger) engine.camera(4, 2, x, y);
  } else {
    const v = engine.value(p.value);
    if (twice || plus) {
      if (p.part === 2 && v.card < 0 && v.type < 5) { engine.select(p.value, 1); beginEdit(p.value); }
      // A row that stands for a card leads there; the head of a card comes up to reading size.
      else engine.select(p.value, 2);
    } else engine.select(p.value, 0);
    tellSelection(true);
  }
  wake();
}

function tellCounts() { const f = engine.facts(); say('counts', { shown: f.shown, cards: f.cards }); }

function beginEdit(value) {
  const facts = engine.facts();
  const v = engine.value(value);
  if (!v || v.type >= 5) return;
  if (facts.broken) { say('note', { text: 'Fix the source first, then values can be edited here' }); return; }
  if (v.end - v.start > PREVIEW) { say('note', { text: 'This value is too long to edit here' }); return; }
  const raw = engine.raw(value);
  const isText = v.type === 4;
  const plain = isText ? engine.plain(value) : null;
  // Text with half a surrogate pair has no plain form, and a text field turns every carriage return
  // into a line feed. Both are edited as JSON, so nothing changes that nobody typed.
  const asText = isText && plain.clean && !plain.text.includes('\r');
  engine.select(value, 1);
  following = value;
  say('edit', { value, text: asText ? plain.text : raw, asText, wasText: isText, rect: engine.rect(value) });
  wake();
}

function afterEdit() {
  words.reset();
  miniStale = true;
  tellDocument('map', true);
  tellSelection();
  if (query.text) search(query.text, query.scope, false);
  wake();
}

async function picture({ kind, scale }) {
  const f = engine.frame(performance.now());
  const all = kind === 'png-all';
  const margin = 40;
  const w = all ? f.w + margin * 2 : size.w, h = all ? f.h + margin * 2 : size.h;
  const cx = all ? f.w / 2 : f.x, cy = all ? f.h / 2 : f.y;
  const zoom = all ? 1 : f.z;
  // Browsers stop at about 16,000 pixels a side; memory asks for less.
  const s = Math.min(scale, 12000 / (w * 1), 12000 / (h * 1), Math.sqrt(90e6 / (w * h)));
  const W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s));
  const sheet = new OffscreenCanvas(W, H);
  const pen = sheet.getContext('2d');
  const T = 1536;
  const selected = engine.facts().selection;
  // Until the end no other message may move the camera or change the map, and no frame is drawn.
  drawing = true;
  if (selected >= 0) engine.select(-1, 0);
  engine.probe(-1e9, -1e9, true);
  words.reset();
  try {
    for (let ty = 0; ty < H; ty += T) {
      for (let tx = 0; tx < W; tx += T) {
        const tw = Math.min(T, W - tx), th = Math.min(T, H - ty);
        engine.camera(0, tw / s, th / s, s);
        const z = zoom;
        engine.camera(9, cx + (tx + tw / 2 - W / 2) / s / z, cy + (ty + th / 2 - H / 2) / s / z, z);
        const now = performance.now();
        const t = engine.frame(now);
        gpu.fill(gpu.boxes, t.boxes, t.boxCount);
        words.compose(t.runs.slice(), t.ids.slice(), t.runCount, true, Infinity, now);
        const image = gpu.tile(tw, th, () => { gpu.begin(tw, th); gpu.drawBoxes(gpu.boxes); gpu.drawText(); });
        pen.putImageData(image, tx, ty);
      }
      say('making', { share: Math.min(1, (ty + T) / H) });
      await breathe();
    }
  } finally {
    engine.camera(0, size.w, size.h, size.dpr);
    engine.camera(9, f.x, f.y, f.z);
    if (selected >= 0) engine.select(selected, 0);
    words.reset();
    drawing = false;
    wake();
    takeUp();
  }
  return { blob: await sheet.convertToBlob({ type: 'image/png' }), w: W, h: H };
}

const actions = {
  async init(m) {
    wasmBytes = m.wasm;
    calm = m.calm;
    size = m.size;
    await Promise.all(m.fonts.map(async (f) => {
      const face = new FontFace(f.family, f.data, { weight: '300 700', unicodeRange: f.range });
      self.fonts.add(await face.load());
    }));
    m.canvas.width = Math.round(size.w * size.dpr);
    m.canvas.height = Math.round(size.h * size.dpr);
    try { gpu = new Gpu(m.canvas); } catch (error) { say('cannot', { what: 'webgl', text: error.message }); return; }
    try { engine = await Engine.start(wasmBytes); } catch (error) { gpu = null; say('cannot', { what: 'wasm', text: error.message }); return; }
    words = new Words(gpu, (id, role) => engine.letters(id, role));
    m.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; });
    m.canvas.addEventListener('webglcontextrestored', () => { dead = false; frameAsked = false; gpu.build(); words.reset(); miniStale = true; wake(); });
    settle(engine);
    actions.theme(m);
    say('ready');
    wake();
  },
  theme(m) {
    theme = m.theme;
    gpu.setTheme(theme.ground, theme.palette);
    words.setInks(theme.inks, theme.halo);
    wake();
  },
  size(m) {
    size = m.size;
    engine.camera(11, size.cover, size.low);
    gpu.canvas.width = Math.round(size.w * size.dpr);
    gpu.canvas.height = Math.round(size.h * size.dpr);
    engine.camera(0, size.w, size.h, size.dpr);
    miniStale = true;
    // Draw at once: a resized canvas is blank until then.
    frame(performance.now());
  },
  mini(m) { mini = m.box; miniStale = true; wake(); },
  // A hand took the overview or let it go. It must not fade away under it.
  hold(m) { miniHeld = m.on; wake(); },
  calm(m) { calm = m.on; engine.camera(8, calm ? 1 : 0); wake(); },
  open(m) { back(true); fitting = true; query = { text: '', scope: 0 }; engine.read(new Uint8Array(m.data), m.how ?? 1); return readAll('open', true); },
  type(m) { back(true); engine.retype(m.text, performance.now()); return readAll('type', false); },
  pan(m) { engine.camera(1, m.dx, m.dy); stirred = performance.now(); wake(); },
  glide(m) { engine.camera(2, m.vx, m.vy); wake(); },
  zoom(m) { engine.camera(m.smooth ? 4 : 3, m.by, m.x, m.y); wake(); },
  scale(m) { engine.camera(10, m.z); wake(); },
  fit() { fitting = true; engine.camera(6); wake(); },
  stop() { engine.camera(7); wake(); },
  hover(m) { hover = m; wake(); },
  tap: tapped,
  over(m) {
    const at = miniToMap(m.x, m.y);
    if (m.jump) engine.camera(5, at.x, at.y, at.z); else engine.camera(9, at.x, at.y, at.z);
    wake();
  },
  walk(m) { const shown = engine.facts().shown; engine.walk(m.dir); tellSelection(true); if (engine.facts().shown !== shown) { miniStale = true; tellCounts(); } wake(); },
  fold(m) {
    const value = engine.facts().selection;
    if (value >= 0) { engine.fold(0, value); miniStale = true; tellSelection(); tellCounts(); wake(); }
  },
  level(m) { fitting = true; engine.fold(2, m.depth); miniStale = true; tellSelection(); tellCounts(); wake(); },
  select(m) { engine.select(m.value, m.show); miniStale = true; tellSelection(m.quiet !== true); tellCounts(); wake(); },
  // Brings the selection clear of the edges and of the panel that tells about it, if it is not.
  reveal() {
    const value = engine.facts().selection;
    if (value < 0) return;
    engine.select(value, 1);
    wake();
  },
  caret(m) {
    // A place in the panel: row and the bytes before it on that row.
    const span = engine.rowSpans(m.row, m.row + 1);
    if (!span.length) return;
    const value = engine.valueAt(span[0] + m.bytes);
    // Between the lines of JSON Lines there is no value to go to.
    if (value < 0 || (value === 0 && engine.facts().lines)) return;
    engine.select(value, m.show);
    miniStale = true;
    tellSelection(false);
    tellCounts();
    wake();
  },
  find(m) { return search(m.text, m.scope, m.go); },
  hit(m) {
    const value = engine.hit(m.how);
    if (value < 0) return;
    miniStale = true;
    const f = engine.facts();
    say('found', { count: f.hits, at: f.hit, done: f.searched });
    tellSelection(true);
    tellCounts();
    wake();
  },
  rows: sendRows,
  // A byte of the text as a place in the panel.
  aim(m) { const row = engine.rowOf(m.byte); say('aim', { row, at: engine.sourceText(engine.rowSpans(row, row + 1)[0], m.byte).length }); },
  wrap(m) {
    wrap = m.columns;
    if (home) return;
    const facts = engine.facts();
    if (facts.bytes && !canEdit(facts)) { tellDocument('wrap', false); if (facts.ready) tellSelection(); }
  },
  edit(m) { beginEdit(m.value ?? engine.facts().selection); },
  put(m) {
    const wrong = engine.edit(m.value, m.text, m.quote);
    if (wrong) { say('refused', { text: wrong }); return; }
    following = -1;
    say('accepted');
    afterEdit();
  },
  letgo() { following = -1; },
  history(m) {
    const how = engine.history(m.again);
    if (how === 1) afterEdit();
    else if (how === 2) return readAll('history', true);
  },
  copy(m) {
    const v = engine.value(m.value);
    if (!v) return;
    const text = m.what === 'path' ? engine.path(m.value) : m.what === 'plain' && v.type === 4 ? engine.plain(m.value).text : engine.raw(m.value);
    say('copy', { text, id: m.id });
  },
  reshape(m) {
    const bytes = engine.make(m.what);
    if (!bytes) return;
    engine.retype(bytes, performance.now());
    return readAll('history', true);
  },
  async export(m) {
    if (m.kind === 'json') {
      const core = home ?? engine;
      say('file', { blob: new Blob([core.source(0, core.facts().bytes)], { type: 'application/json' }), kind: m.kind, id: m.id });
    } else if (m.kind === 'svg') {
      const bytes = engine.make(2, m.style);
      if (!bytes) { say('note', { text: 'An SVG can hold 20,000 cards. Fold some branches first, or save a PNG.' }); return; }
      say('file', { blob: new Blob([bytes], { type: 'image/svg+xml' }), kind: m.kind });
    } else {
      say('file', { ...(await picture(m)), kind: m.kind });
    }
  },
  // Long work for tools and formats.
  job(m) { return jobs.run(m); },
  'job-stop'(m) { jobs.stop(m.id); },
  'alone-broke'(m) { jobs.broke(m); },
  part(m) { jobs.arrived(m); },
  unmark() { back(); engine.marksClear(); miniStale = true; wake(); say('marked'); },
  behind(m) { behind = m.on; wake(); },
  // For tests: where a value is drawn, in CSS pixels of the map.
  where(m) { const value = engine.resolve(m.path); say('where', { value, rect: value < 0 ? null : engine.rect(value), zoom: engine.frame(performance.now()).z }); },
  // For measuring: keeps the time of every frame drawn from now on, then hands the list over.
  log(m) {
    if (m.on) { log = []; return; }
    say('log', { frames: log ?? [], origin: performance.timeOrigin });
    log = null;
  },
};

// These would change the open document, which is not on the map while a tool shows its own.
const CHANGES = new Set(['put', 'edit', 'history', 'reshape']);

let queue = Promise.resolve();
onmessage = ({ data }) => receive(data);

// These move the camera somewhere else than to the whole map.
const ELSEWHERE = new Set(['pan', 'glide', 'zoom', 'scale', 'stop', 'over', 'select', 'hit', 'find', 'walk', 'tap', 'caret', 'reveal']);

function receive(data) {
  if (ELSEWHERE.has(data.t)) fitting = false;
  if (home && CHANGES.has(data.t)) { say('note', { text: 'This map belongs to the tool. Close the tool to change the document.' }); return; }
  // A new document replaces the one being read, and what was still to happen to the old one.
  if (data.t === 'open' && !drawing) drop();
  else if (drawing || ((WHOLE.has(data.t) || data.doc) && (reading || later.length))) { later.push(data); return; }
  const act = guarded(() => actions[data.t](data));
  // Nothing may run before the core and the fonts are there.
  if (data.t === 'init') queue = Promise.resolve(act());
  else if (gpu && engine) act();
  else queue.then(() => { if (gpu) act(); });
}

// Forgets what waits. Who waits for an answer gets one.
function drop() {
  for (const data of later.splice(0)) {
    if (data.t === 'job') jobs.refuse(data, 'changed');
    if (data.t === 'export' && data.id) say('file', { blob: null, id: data.id });
  }
}
function takeUp() { for (const data of later.splice(0)) receive(data); }
