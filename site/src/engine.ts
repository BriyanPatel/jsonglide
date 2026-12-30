// The app's own engine, for the live maps in this page. Each host element gets an engine of its own.

import workerUrl from '../.generated/engine.js?url';
import wasmUrl from '../.generated/core.wasm?url';
import app from '../.generated/app.json';
import { mapTheme } from '../.generated/colours.js';
import { onTheme, theme } from './theme';
import latin from './fonts/mono-latin.woff2?url';
import latinExt from './fonts/mono-latin-ext.woff2?url';

export type Message = { t: string; [key: string]: any };
export type Spot = { value: number; x: number; y: number; w: number; h: number };

export const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Engine {
  readonly canvas = document.createElement('canvas');
  w = 1;
  h = 1;
  host: HTMLElement | null = null;
  #worker: Worker;
  #hears = new Map<string, Set<(m: Message) => void>>();
  #watch = new ResizeObserver(() => this.#measure());
  #end: () => void = () => {};

  private constructor(worker: Worker) {
    this.#worker = worker;
    this.canvas.className = 'live';
    worker.onmessage = ({ data }) => this.#hears.get(data.t)?.forEach((f) => f(data));
  }

  static async start(host: HTMLElement): Promise<Engine> {
    if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) throw new Error('This browser has no OffscreenCanvas');
    const get = async (url: string) => {
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
      return answer.arrayBuffer();
    };
    const [wasm, ...fonts] = await Promise.all([get(wasmUrl), get(latin), get(latinExt)]);
    const engine = new Engine(new Worker(workerUrl));
    const ready = new Promise<void>((go, stop) => {
      engine.on('ready', () => go());
      engine.on('cannot', (m) => stop(new Error(m.text)));
      engine.#worker.addEventListener('error', (e) => stop(new Error(e.message)));
    });
    engine.#place(host);
    const off = engine.canvas.transferControlToOffscreen();
    engine.#worker.postMessage({
      t: 'init', canvas: off, wasm, size: engine.#size(), theme: mapTheme(theme()), calm: calm.matches,
      fonts: app.fonts.map((f, i) => ({ ...f, data: fonts[i] })),
    }, [off, ...fonts]);
    try { await ready; } catch (e) { engine.stop(); throw e; }
    const still = () => engine.send({ t: 'calm', on: calm.matches }), paint = onTheme(() => engine.send({ t: 'theme', theme: mapTheme(theme()) }));
    calm.addEventListener('change', still);
    engine.#end = () => { calm.removeEventListener('change', still); paint(); };
    return engine;
  }

  stop() { this.#end(); this.#watch.disconnect(); this.#worker.terminate(); this.canvas.remove(); this.host = null; }
  send(message: Message) { this.#worker.postMessage(message); }
  on(t: string, f: (m: Message) => void) {
    if (!this.#hears.has(t)) this.#hears.set(t, new Set());
    this.#hears.get(t)!.add(f);
    return () => { this.#hears.get(t)!.delete(f); };
  }
  // The next answer of a kind.
  ask(message: Message, answer: string, fits: (m: Message) => boolean = () => true): Promise<Message> {
    return new Promise((go) => {
      const stop = this.on(answer, (m) => { if (fits(m)) { stop(); go(m); } });
      this.send(message);
    });
  }
  async spot(path: string): Promise<Spot> { return await this.ask({ t: 'spot', path }, 'spot', (m) => m.path === path) as unknown as Spot; }
  // The file as the app would save it.
  async save(): Promise<Uint8Array> { return new Uint8Array(await (await this.ask({ t: 'export', kind: 'json' }, 'file')).blob.arrayBuffer()); }

  #place(host: HTMLElement) {
    this.host = host;
    const still = host.querySelector('.still');
    if (still) still.after(this.canvas); else host.prepend(this.canvas);
    this.w = Math.max(1, host.clientWidth);
    this.h = Math.max(1, host.clientHeight);
    this.#watch.observe(host);
  }
  #size() {
    // A very large screen gets fewer pixels, so it still moves at full speed.
    const most = Math.sqrt(9e6 / (this.w * this.h));
    return { w: this.w, h: this.h, dpr: Math.max(1, Math.min(devicePixelRatio || 1, 2, most)), cover: 0, low: 0 };
  }
  #measure() {
    if (!this.host) return;
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.send({ t: 'size', size: this.#size() });
  }
}
