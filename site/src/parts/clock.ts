// The same measurement as ours, on the visitor's own computer.

import { calm, Engine } from '../engine';
import { hands } from './_hands';

const count = (v: number) => v.toLocaleString('en-GB');
const spell = (ms: number) => (ms < 995 ? `${(ms / 1000).toFixed(2)} s` : `${(ms / 1000).toFixed(1)} s`);

export default function clock(part: HTMLElement) {
  const $ = (id: string) => document.getElementById(id)!;
  const host = $('proof-map'), what = $('proof-what'), time = $('proof-time'), said = $('proof-said');
  const buttons = [...part.querySelectorAll<HTMLButtonElement>('[data-proof]')];
  let engine: Engine | null = null, round = 0, ticking = 0;
  const end = () => { round++; cancelAnimationFrame(ticking); engine?.stop(); engine = null; };
  const show = (state: string) => { part.dataset.is = state; host.tabIndex = state === 'done' ? 0 : -1; };
  time.textContent = '0.00 s';
  hands(host, { send: (m) => engine?.send(m) });

  async function run(volumes: number, button: HTMLButtonElement) {
    end();
    const me = round;
    buttons.forEach((b) => { b.disabled = true; b.setAttribute('aria-pressed', String(b === button)); });
    show('making');
    what.textContent = 'Not counted yet';
    time.textContent = '0.00 s';
    said.textContent = 'Making the file.';
    try {
      const e = engine = await Engine.start(host);
      if (me !== round) { e.stop(); return; }
      e.on('making', (m) => { part.style.setProperty('--share', String(m.share)); said.textContent = `Making the file, ${Math.round(m.share * 100)}% done.`; });
      e.on('made', (m) => { 
        show('opening');
        e.canvas.classList.add('on');
        what.textContent = 'Opening';
        said.textContent = `Opening ${(m.bytes / 1e6).toFixed(0)} MB.`;
        // The hand of the clock. The time that stays is the measured one.
        const from = performance.now(), tick = () => { time.textContent = `${((performance.now() - from) / 1000).toFixed(2)} s`; ticking = requestAnimationFrame(tick); };
        if (!calm.matches) tick();
      });
      const m = await new Promise<{ ms: number; cards?: number; [k: string]: any }>((go, stop) => {
        e.on('shown', (m) => go(m as any));
        for (const bad of ['crash', 'fault', 'gone']) e.on(bad, () => stop(new Error(bad)));
        e.send({ t: 'more', n: volumes });
      });
      if (me !== round) return;
      cancelAnimationFrame(ticking);
      show('done');
      time.textContent = spell(m.ms);
      what.textContent = `${count(m.cards!)} cards, your computer`;
      said.textContent = `Measured just now in this browser, from ${(m.bytes / 1e6).toFixed(0)} MB in memory to the complete map. The map is live: drag it, or zoom in until you can read it.`;
    } catch (error) {
      if (me !== round) return;
      console.warn('The measurement stopped:', error);
      end();
      show('failed');
      time.textContent = '0.00 s';
      what.textContent = 'Stopped';
      said.textContent = 'This did not work here. The browser may have no WebGL 2 or not enough free memory. A smaller file may still open.';
    } finally { if (me === round || !engine) buttons.forEach((b) => { b.disabled = false; }); }
  }
  buttons.forEach((b) => b.addEventListener('click', () => void run(Number(b.dataset.proof), b)));
  part.querySelectorAll<HTMLButtonElement>('[data-proof-zoom]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.proofZoom === 'fit') engine?.send({ t: 'fit' }); else engine?.send({ t: 'zoom', by: b.dataset.proofZoom === 'in' ? 3 : 1 / 3, x: host.clientWidth / 2, y: host.clientHeight / 2, smooth: !calm.matches });
  }));
  // A large file needs a lot of memory, so it goes when nobody looks at it any more. The measured time stays.
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting || !engine) return;
    const measured = part.dataset.is === 'done';
    end();
    buttons.forEach((b) => { b.disabled = false; b.setAttribute('aria-pressed', 'false'); });
    if (measured) { show('closed'); said.textContent = 'Measured in this browser. The map is closed again to free its memory.'; } else { show(''); time.textContent = '0.00 s'; what.textContent = 'Not started'; said.textContent = 'Choose a number of cards. The clock starts when the file is made, and stops by itself.'; }
  }, { rootMargin: '120% 0px' }).observe(part);
}
