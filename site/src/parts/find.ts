// "A search across every value": the live engine with a search field, a value panel and an editor.

import { calm, Engine, type Message } from '../engine';
import { hands } from './_hands';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const count = (n: number) => n.toLocaleString('en-GB');
const DARK = '$.seas.biscay.lights[214].status';
const kinds = ['Null', 'True or false', 'True or false', 'Number', 'Text', 'List', 'Object'];

class Bench {
  #host = document.querySelector<HTMLElement>('[data-host=bench]')!;
  #query = $<HTMLInputElement>('query');
  #found = $('found');
  #panel = $('panel');
  #value = $<HTMLInputElement>('value');
  #result = $('result');
  #undo = $('undo');
  #tries = [...document.querySelectorAll<HTMLButtonElement>('[data-try]')];
  #engine: Engine | null = null;
  #picked: Message | null = null;
  #asked = 0;
  #typing = 0;
  #edited = false;
  #undone = false;
  #sent = false;
  #original: Uint8Array | null = null;
  #begun: Promise<void> | null = null;

  constructor() {
    $('start-map').addEventListener('click', () => void this.#need());
    this.#query.addEventListener('input', () => { this.#stopTyping(); this.#sent = false; this.#mark(null); });
    this.#query.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { if (e.shiftKey) this.#step(false); else if (this.#sent) this.#step(true); else this.#find(); } });
    $('next').addEventListener('click', () => this.#step(true));
    $('prev').addEventListener('click', () => this.#step(false));
    $('apply').addEventListener('click', () => this.#apply());
    this.#value.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) this.#apply(); });
    this.#undo.addEventListener('click', () => { this.#undone = true; this.#engine?.send({ t: 'history', again: false }); });
    $('download').addEventListener('click', () => void this.#download());
    $('again').addEventListener('click', () => void this.#again());
    this.#tries.forEach((b) => b.addEventListener('click', () => this.#try(b.dataset.try!)));
    document.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
      const how = b.dataset.zoom;
      if (how === 'fit') this.#engine?.send({ t: 'fit' });
      else this.#zoom(how === 'in' ? 1.8 : 1 / 1.8, this.#host.clientWidth / 2, this.#host.clientHeight / 2, true);
    }));
    hands(this.#host, { send: (m) => this.#engine?.send(m), touched: () => this.#stopTyping(), picked: () => this.#picked?.value });
  }

  // Starts the engine once, with lights.json made here in the browser.
  begin() { return (this.#begun ??= this.#begin()); }
  async #begin() {
    const page = document.documentElement.classList;
    try {
      const engine = await Engine.start(this.#host);
      this.#take(engine);
      await engine.ask({ t: 'sample' }, 'took');
      engine.send({ t: 'fit' });
      this.#engine = engine;
      await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
      engine.canvas.classList.add('on');
      page.add('mapped');
    } catch (error) {
      // Without the engine, everything that needs it goes away and the text says so.
      console.warn('The live map did not start:', error);
      page.add('no-map');
    }
  }
  #take(engine: Engine) {
    this.#before();
    engine.on('found', (m) => {
      if (!this.#sent) return;
      if (m.path) { this.#found.textContent = m.count ? 'Path' : 'No such path'; }
      else this.#found.textContent = m.count ? `${count(m.at >= 0 && m.at < m.count ? m.at + 1 : 1)} of ${count(m.count)}` : m.done === 1 ? 'Nothing found' : '';
      this.#found.classList.toggle('none', m.done === 1 && !m.count);
      if (m.done === 1 && !m.count && this.#query.value === 'dark') { this.#found.textContent = 'None left'; this.#found.classList.remove('none'); }
      $<HTMLButtonElement>('next').disabled = $<HTMLButtonElement>('prev').disabled = m.path || m.count < 2;
      if (m.done === 1 && this.#asked) {
        const ms = performance.now() - this.#asked;
        this.#asked = 0;
        if (m.count) this.#say(m.path ? 'Flying to that path.' : `Searched the whole file in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms on this device.`);
      }
    });
    engine.on('selection', (m) => this.#show(m));
    engine.on('document', () => {
      if (!this.#edited && !this.#undone) return;
      this.#undo.hidden = this.#undone;
      this.#edited = this.#undone = false;
      void this.#compare();
    });
    engine.on('refused', (m) => { this.#edited = false; this.#say(m.text, true); });
    engine.on('view', (m) => { $('percent').textContent = `${m.zoom < 0.1 ? (m.zoom * 100).toFixed(1) : Math.round(m.zoom * 100)}%`; });
  }

  #say(text: string, bad = false) { this.#result.textContent = text; this.#result.classList.toggle('bad', bad); }
  #mark(which: string | null) { this.#tries.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.try === which))); }

  async #need() {
    if (this.#engine) return true;
    const button = $<HTMLButtonElement>('start-map');
    button.disabled = true;
    button.textContent = 'Starting';
    await this.begin();
    return !!this.#engine;
  }

  async #find() {
    if (!(await this.#need())) return;
    const text = this.#query.value;
    this.#engine?.send({ t: 'letgo' });
    this.#say('');
    this.#undo.hidden = true;
    this.#sent = text !== '';
    if (!text) { this.#found.textContent = ''; this.#engine?.send({ t: 'find', text: '', scope: 0, go: false }); return; }
    this.#asked = performance.now();
    this.#engine?.send({ t: 'find', text, scope: 0, go: true });
  }
  #step(on: boolean) { if (this.#sent) this.#engine?.send({ t: 'hit', how: on ? 0 : 1 }); else this.#find(); }

  #stopTyping() { clearTimeout(this.#typing); this.#typing = 0; }

  // Writes into a field the way a person would. Any click or key on the map or the field stops it.
  #write(field: HTMLInputElement, text: string, then: () => void) {
    this.#stopTyping();
    if (calm.matches) { field.value = text; then(); return; }
    let i = 0;
    const key = () => {
      field.value = text.slice(0, ++i);
      this.#typing = window.setTimeout(i < text.length ? key : then, i < text.length ? 70 : 220);
    };
    key();
  }

  async #try(which: string) {
    this.#mark(which);
    const box = this.#host.closest('.window')!.getBoundingClientRect();
    if (box.top < 60 || box.bottom > innerHeight) this.#host.closest('.window')!.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    if (!(await this.#need())) return;
    if (which === 'find') {
      this.#sent = false;
      this.#write(this.#query, 'dark', () => this.#find());
      return;
    }
    const engine = this.#engine!, { value } = await engine.spot(DARK);
    if (this.#picked?.value !== value) await engine.ask({ t: 'select', value, show: 2 }, 'selection', (m) => m.value === value);
    if (this.#value.value === 'lit') { this.#say('It is lit already. Start over to try again.'); return; }
    // A late answer of the search may put the old value back into the field in the meantime.
    this.#write(this.#value, 'lit', () => { this.#value.value = 'lit'; void this.#apply(); });
  }

  #before() {
    this.#stand('before');
    this.#lines(['"status": "dark",'], []);
    $('diff-text').textContent = 'Nothing has changed yet.';
  }
  // What the lines below the map show: the file as it was, or the change. The card behind the map says the same.
  #stand(is: 'before' | 'after') { $('bench').dataset.is = is; $('after').hidden = is === 'before'; }

  async #download() {
    const url = URL.createObjectURL(new Blob([await this.#engine!.save() as BlobPart], { type: 'application/json' })), a = document.createElement('a');
    a.href = url;
    a.download = 'lights.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  // Opens the file again as it was at the start.
  async #again() {
    const engine = this.#engine!;
    this.#stopTyping();
    this.#edited = this.#undone = this.#sent = false;
    engine.send({ t: 'select', value: -1, show: 0 });
    engine.send({ t: 'find', text: '', scope: 0, go: false });
    await engine.ask({ t: 'sample' }, 'took');
    engine.send({ t: 'fit' });
    this.#query.value = this.#found.textContent = '';
    $<HTMLButtonElement>('next').disabled = $<HTMLButtonElement>('prev').disabled = true;
    this.#undo.hidden = true;
    this.#picked = null;
    this.#panel.hidden = true;
    this.#say('');
    this.#mark(null);
    this.#before();
    this.#tries[0].focus({ preventScroll: true });
  }
  #lines(old: string[], now: string[]) {
    const line = (tag: string) => (text: string) => { const n = document.createElement(tag); n.textContent = text.trim(); return n; };
    const all = [...old.map(line(now.length ? 'del' : 'span')), ...now.map(line('ins'))];
    $('diff-lines').replaceChildren(...all.flatMap((n, i) => (i ? ['\n', n] : [n])));
  }

  // Saves the file from the engine and compares it with the original, byte by byte.
  async #compare() {
    const a = this.#original!, b = await this.#engine!.save();
    const most = Math.min(a.length, b.length);
    let from = 0, back = 0;
    while (from < most && a[from] === b[from]) from++;
    if (from === a.length && from === b.length) {
      this.#before();
      this.#say(`Undone. All ${count(a.length)} bytes are the same as before.`);
      $('diff-text').textContent = 'The file is as it was.';
      return;
    }
    while (back < most - from && a[a.length - 1 - back] === b[b.length - 1 - back]) back++;
    const text = new TextDecoder();
    // Whole lines around the change.
    const lines = (file: Uint8Array) => {
      const start = file.lastIndexOf(10, from - 1) + 1, end = file.indexOf(10, file.length - back);
      return text.decode(file.subarray(start, Math.min(end < 0 ? file.length : end, start + 4000))).split('\n').slice(0, 6);
    };
    this.#stand('after');
    this.#mark(null);
    this.#lines(lines(a), lines(b));
    this.#say('Changed.');
    $('diff-text').textContent = `This page saved the file and compared it with the original. The change is here, at byte ${count(from)}. The other ${count(from + back)} bytes are the same.`;
  }

  #show(m: Message) {
    this.#picked = m.value < 0 ? null : m;
    this.#panel.hidden = !this.#picked;
    if (!this.#picked) return;
    const box = $('crumbs');
    box.replaceChildren(...m.crumbs.map((c: { value: number; label: string }, i: number) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.label || '""';
      if (i === m.crumbs.length - 1) b.setAttribute('aria-current', 'true');
      b.onclick = () => this.#engine?.send({ t: 'select', value: c.value, show: 2 });
      return b;
    }));
    box.scrollLeft = box.scrollWidth;
    const holds = m.type >= 5;
    $('kind').textContent = holds ? `${kinds[m.type]} of ${count(m.members)}` : kinds[m.type];
    this.#value.hidden = holds;
    $('apply').hidden = holds;
    this.#value.value = m.plain ?? m.raw;
    this.#value.className = `t${m.type}`;
    this.#undo.hidden = this.#undo.hidden || m.show === true;
  }

  async #apply() {
    const m = this.#picked;
    if (!m || m.type >= 5) return;
    this.#stopTyping();
    const text = this.#value.value, quote = m.type === 4 && m.plain !== null;
    if (text === (quote ? m.plain : m.raw)) { this.#say('That is the value it already has.'); return; }
    this.#original ??= await this.#engine!.save();
    this.#edited = true;
    this.#engine!.send({ t: 'put', value: m.value, text, quote });
  }

  #zoom(by: number, x: number, y: number, soft: boolean) { this.#engine?.send({ t: 'zoom', by, x, y, smooth: soft && !calm.matches }); }
}

export default function find(part: HTMLElement) {
  const bench = new Bench(), root = document.documentElement.classList;
  // With a mouse and room the map is live when it comes into view. Elsewhere it waits for the first touch.
  const { connection, deviceMemory } = navigator as { connection?: { saveData?: boolean }; deviceMemory?: number };
  const roomy = matchMedia('(min-width: 861px) and (hover: hover) and (pointer: fine)').matches && !connection?.saveData && !(deviceMemory! < 4);
  if (!roomy) return;
  const eye = new IntersectionObserver((seen) => { if (seen.some((e) => e.isIntersecting)) { eye.disconnect(); if (!root.contains('no-map')) void bench.begin(); } }, { rootMargin: '30% 0px' });
  eye.observe(part);
}
