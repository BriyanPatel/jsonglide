// The opening: a stage that stands still in the window while the camera follows the scroll over the map.
// The places are in world.ts, the drawing in gl.ts, the type in index.html and world.css.
import { Camera, Stage, type Card, type Line, type Pose } from './gl';
import { EXIT, checking, comparing, land, leading, opening, places, poseAt, route, stop, TOP, type Frame } from './world';

const root = document.documentElement, $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pic = import.meta.glob(['./pic/*.avif', './pic/*.webp', '!./pic/still-*'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (name: string, type = 'avif') => pic[`./pic/${name}-${root.dataset.theme}.${type}`];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// Snap and float: most of the way at once, then a long soft landing. cubic-bezier(0, .55, .2, 1)
const settle = (t: number) => { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2, x = 3 * (1 - m) * m * m * .2 + m * m * m; if (x < t) a = m; else b = m; } const m = (a + b) / 2; return 3 * (1 - m) * (1 - m) * m * .55 + 3 * (1 - m) * m * m + m * m * m; };

type Name = 'first' | 'numbers' | 'compare' | 'check';
type Pin = { el: HTMLElement; place: Name; p: number[]; depth: number; x: number; y: number; w: number; h: number; span: [number, number]; shift: number[]; stem: number; seen: number };

export class Page {
  stage: Stage; cam = new Camera(); frame!: Frame; home!: Record<Name, Pose>; keys!: [number, Pose][]; pins: Pin[] = [];
  s = 0; last = 0; asleep = true; open = 0; began = 0; room = { x: 0, y: 0, w: 0 }; gap = 0;
  stops: Card[] = []; lens = { p: [0, 0, 0], w: 0, depth: 1 }; mx = 0; my = 0; tx = 0; ty = 0; roadLength = 1; stations: number[] = [];
  want = new Set<string>(); landed = false; trunk = 0; trunkFoot = 0; trunkSet = 0; slow = 0; late = 0; world = $('world'); scenes = this.world.dataset.scenes!.split(' ').filter(Boolean); end = 7.6; lensEl = $<HTMLImageElement>('lens');

  constructor() {
    this.stage = new Stage($<HTMLCanvasElement>('map'));
    this.measure();
    addEventListener('scroll', () => this.wake(), { passive: true });
    new ResizeObserver(() => { this.measure(); this.wake(); }).observe(root);
    document.fonts.ready.then(() => { this.measure(); this.wake(); });
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) addEventListener('pointermove', (e) => { this.tx = e.clientX / innerWidth - .5; this.ty = e.clientY / innerHeight - .5; this.wake(); }, { passive: true });
    this.world.addEventListener('focusin', (e) => { const p = (e.target as HTMLElement).closest('.first'); if (p && this.s > .5) scrollTo({ top: 0 }); });
  }

  measure() {
    const box = $('stage'), W = box.clientWidth, H = box.clientHeight, phone = W <= 900;
    if (this.frame && this.frame.W === W && Math.abs(this.frame.H - H) < 1 && document.fonts.status !== 'loaded') return;
    this.frame = { W, H, phone };
    this.stage.ratio = (devicePixelRatio > 2 ? 2 : devicePixelRatio > 1 ? devicePixelRatio : 2) * (this.slow > 1 ? .7 : 1);
    const { home, keys } = places(this.frame, this.scenes); this.home = home; this.keys = keys; this.end = keys[keys.length - 1][0];
    const rect = (el: HTMLElement) => { let x = 0, y = 0, e: HTMLElement | null = el; while (e && e !== box) { x += e.offsetLeft; y += e.offsetTop; const t = getComputedStyle(e).translate; if (t && t !== 'none') { const [a, b = '0'] = t.split(' '); x += a.endsWith('%') ? e.offsetWidth * parseFloat(a) / 100 : parseFloat(a); y += b.endsWith('%') ? e.offsetHeight * parseFloat(b) / 100 : parseFloat(b); } e = e.offsetParent as HTMLElement | null; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; };
    const spans: Record<string, [number, number]> = { first: [-9, 1.15], numbers: [1.25, 3.75], compare: [3.95, this.scenes.length > 1 ? 6.15 : 99], check: [this.scenes.length > 1 ? 6.15 : 3.95, 99] };
    this.pins = [...box.querySelectorAll<HTMLElement>('[data-pin]')].map((el) => {
      const place = el.closest<HTMLElement>('[data-place]')!.dataset.place as Name, r = rect(el);
      this.cam.set(home[place], W, H);
      const stem = el.dataset.step ? parseFloat(getComputedStyle(el).getPropertyValue('--stem')) * innerHeight / 100 : 0;
      const x = r.x + (el.dataset.step ? 0 : r.w / 2), y = r.y + (el.dataset.step ? stem : r.h / 2);
      const p = el.dataset.pin === 'sky' ? this.cam.far(x, y, 5200) : el.dataset.step ? this.cam.hit(x, y, TOP) : this.cam.hit(x, y, place === 'first' ? 30 : 0);
      return { el, place, p, depth: this.cam.see(p)[2], x, y, w: r.w, h: r.h, span: spans[place], shift: [0, 0], stem, seen: -1 };
    });
    const room = rect($('room'));
    this.room = { x: room.x + room.w / 2 + (phone ? 0 : 5), y: room.y + room.h / 2, w: phone ? Math.min(room.h * .9, W * .62) : room.w * .82 }; this.gap = phone ? room.h : room.w;
    const pin = (id: string) => this.pins.find((q) => q.el.id === id)!;
    if (phone) { pin('say-a').shift = [0, this.gap * .36]; pin('say-b').shift = [0, -this.gap * .36]; } else { pin('say-a').shift = [this.gap * .42, 0]; pin('say-b').shift = [-this.gap * .42, 0]; }
    this.stops = this.pins.filter((q) => q.el.dataset.step).map((q, i) => stop(i, q.p, home.numbers.yaw, phone));
    // the card by the lens
    this.cam.set(home.first, W, H);
    const low = phone ? Math.max(0, 790 - H) * .95 : 0, lw = phone ? Math.min(W, 520) : Math.max(560, Math.min(W * .5, H * .84)), lp = phone ? [W * 1.0, H * .955 + low] : [W * 1.045, H * .85], far = 2 * H * .5;
    this.lens = { p: this.cam.far(lp[0], lp[1], far), w: lw, depth: far };
    this.roads();
  }

  // One line through the whole page: from the first card over the land to every place.
  roads() {
    const { home, frame } = this, { W, H, phone } = frame, lines: Line[] = [];
    this.cam.set(home.first, W, H);
    const { hero, root: base, pos } = opening(this.cam, frame, this.room, 1);
    // No line stands between the two halves of the headline: they come in and go out above it or below it.
    const hx = hero.x, hy = hero.y + hero.h * .39, foot = hero.y - hero.h * .37, out = phone ? 30 : 34;
    lines.push(phone ? { points: [[hx - W, hy], [hx - hero.w / 2 + 30, hy]], width: 2.4, tone: 1 } : { points: route([[base.x + base.w / 2, base.y + base.h * .34], [hx - hero.w / 2 - out, base.y + base.h * .34], [hx - hero.w / 2 - out, foot], [hx - hero.w / 2 + 30, foot]]), width: 2.4, tone: 1 });
    if (pos) lines.push({ points: route([[hx + hero.w / 2 - 20, foot], [hx + hero.w / 2 + 11, foot], [hx + hero.w / 2 + 11, pos.y + pos.h * .3], [pos.x - pos.w / 2, pos.y + pos.h * .3]], 14), width: 2.2, tone: 3 });
    // onwards
    const panels = this.scenes.map((n) => { this.cam.set(home[n as Name], W, H); return n === 'compare' ? comparing(this.cam, frame, 1, 0).panel : checking(this.cam, frame).panel; }), [a, b] = panels;
    const st = this.stops.map((c) => [c.x, c.y]);
    const px = hx + hero.w / 2 + (phone ? 15 : 24), p: number[][] = [[hx + hero.w / 2 - 20, hy], [px, hy], [px, st[0][1] - 420], [st[0][0], st[0][1] - 420]]; this.trunk = px; this.trunkFoot = hy - (px - hx - hero.w / 2 + 20); if (this.landed && Math.abs(px - this.trunkSet) > 4) this.settleLand();
    st.forEach((q, i) => { p.push([q[0], q[1]]); const n = st[i + 1]; if (n) { p.push([q[0], n[1] - 330 * (1 + i)]); p.push([n[0], n[1] - 330 * (1 + i)]); } });
    if (a) { const gate = a.y + a.h * .22; p.push([st[3][0], gate], [a.x - a.w * .4, gate]); } else p.push([st[3][0], st[3][1] + 4000]);
    const way = [...route(p.slice(0, 3), 22).slice(0, -1), ...route(p.slice(2), 60)]; lines.push({ points: way, width: 2.4, tone: 2 });
    // On a phone the page has no line below the opening, so none is left hanging there.
    if (b && !phone) { const low = Math.min(a.y - a.h / 2, b.y - b.h / 2) - 40;
    lines.push({ points: route([[a.x + a.w * .3, a.y], [a.x + a.w * .3, low], [b.x - b.w * .3, low], [b.x - b.w * .3, b.y]], 30), width: 3, tone: 3 }); }
    // The last piece leaves through the lower edge of the window, where the line of the page goes on (roads.ts).
    if (a && !phone) { this.cam.set(this.keys[this.keys.length - 1][1], W, H); const x = W * EXIT(phone); lines.push({ points: [this.cam.hit(x, H * .7).slice(0, 2), this.cam.hit(x, H * 1.4).slice(0, 2)], width: 2.4, tone: 3 }); }
    this.stage.way(lines);
    let n = 0; const marks: number[] = [0]; way.forEach((q, i) => { if (i) n += Math.hypot(q[0] - way[i - 1][0], q[1] - way[i - 1][1]); if (st.some((t) => t[0] === q[0] && t[1] === q[1])) marks.push(n); }); this.roadLength = n;
  }

  settleLand() { const { phone, H } = this.frame, l = land(phone, H * .7, this.trunk, this.stops); this.stage.land(l.cards, l.split, l.plates, l.lines); this.trunkSet = this.trunk; }

  async load(name: string, i: number) {
    const theme = root.dataset.theme, id = name + theme; if (this.want.has(id)) return; this.want.add(id);
    const im = new Image(); im.src = url(name);
    // a visitor who leaves cancels the pictures further down; only the first one is needed
    try { await im.decode(); } catch (e) { if (i) return; throw e; }
    if (root.dataset.theme === theme) { this.stage.setFace(i, im); this.wake(); }
  }
  async start() {
    this.lensEl.src = url('lens', 'webp');
    await Promise.all([this.load('near', 0), this.lensEl.decode().catch(() => {})]);
    this.stage.dark = Number(root.dataset.theme === 'dark');
    root.classList.add('on'); this.began = performance.now(); this.s = this.target(); if (this.s > .4) this.began = -1e9; this.wake();
    // everything further down comes when the first view stands
    const later = () => { if (!this.landed) { this.landed = true; this.settleLand(); } void this.load('land', 1); };
    'requestIdleCallback' in window ? requestIdleCallback(later, { timeout: 1500 }) : setTimeout(later, 400);
  }
  async paint() {
    this.want.clear(); await Promise.all([this.load('near', 0), this.landed && this.load('land', 1)]);
    this.lensEl.src = url('lens', 'webp'); this.stage.dark = Number(root.dataset.theme === 'dark');
    this.wake();
  }

  target() { return clamp(-this.world.getBoundingClientRect().top / this.frame.H, 0, this.end); }
  wake() { if (this.asleep && this.world.getBoundingClientRect().bottom > 0 && root.classList.contains('on')) { this.asleep = false; this.last = performance.now(); requestAnimationFrame(this.step); } }

  step = (now: number) => {
    // a machine that cannot keep up gets fewer pixels, once
    if (now - this.last > 26 && now - this.began > 1500) { if (++this.late === 24) { this.slow = 2; this.measure(); } } else if (this.late < 24) this.late = Math.max(0, this.late - 1);
    const dt = Math.min(50, Math.max(1, now - this.last)); this.last = now;
    const to = this.target(), f = 1 - Math.exp(-dt / 95), g = 1 - Math.exp(-dt / 260);
    this.s += (to - this.s) * f; if (Math.abs(to - this.s) < 2e-5) this.s = to;
    this.mx += (this.tx - this.mx) * g; this.my += (this.ty - this.my) * g;
    const t = clamp((now - this.began - 120) / 1050); this.open = t < 1 ? settle(t) : 1;
    this.draw();
    const still = this.s === to && this.open >= 1 && Math.abs(this.tx - this.mx) + Math.abs(this.ty - this.my) < 8e-4;
    if (still) this.asleep = true; else requestAnimationFrame(this.step);
  };

  draw() {
    const { frame, stage, home, s } = this, { W, H, phone } = frame, pose = poseAt(this.keys, s);
    const two = this.scenes.length > 1, compare = this.scenes.includes('compare'), check = this.scenes.includes('check');
    if (s > .5 && compare) { this.load('compare', 2); this.load('plain', 3); this.load('lit', 4); } if (check && s > (two ? 3 : .5)) this.load('check', 5);
    const lead = 1 - smooth(.2, 1.2, s), sway = phone ? 0 : .35 + .65 * lead;
    pose.yaw += this.mx * 1.5 * sway; pose.p += this.my * -1.1 * sway; pose.x -= this.mx * 34 * lead; pose.y += this.my * 24 * lead;
    const cards: Card[] = [];
    if (s < 1.9) { this.cam.set(home.first, W, H); cards.push(...opening(this.cam, frame, this.room, this.open).cards); }
    if (s > .3 && s < 4.6) { cards.push(leading(this.cam, this.keys, frame, s, this.stops[0])); if (s > .5) cards.push(...this.stops.slice(1)); }
    if (compare && s > 1.2 && s < 6.6 && [2, 3, 4].every((i) => stage.hasFace(i))) { this.cam.set(home.compare, W, H); cards.push(...comparing(this.cam, frame, smooth(4.0, 4.72, s), smooth(4.3, 5.0, s)).cards); }
    if (check && s > (two ? 4.6 : 1.2) && stage.hasFace(5)) { this.cam.set(home.check, W, H); cards.push(...checking(this.cam, frame).cards); }
    // the pulse runs ahead of the camera
    const run = s < 2 ? -.12 + smooth(.05, 1.9, s) * .54 : s < 3 ? .42 + (s - 2) * .06 : .48 + smooth(3, 4.5, s) * .6;
    this.cam.set(pose, W, H); const lit = this.cam.hit(this.cam.cx, H * .56)[1] - this.trunkFoot, led = smooth(1.25, 1.95, s);
    stage.pulse = [(s < .1 ? -.12 * this.roadLength : lit) * (1 - led) + run * this.roadLength * led, this.roadLength * .05]; stage.time = s * 5 + this.open; stage.lamp = [this.mx + (1 - this.open) * .5, this.my];
    stage.signs = 1 - .35 * smooth(.6, 1.6, s) * (1 - smooth(3.4, 4.4, s));
    this.cam.set(pose, W, H);
    // the type stands on the same map and is moved by the same camera
    const clear: number[][] = [];
    for (const q of this.pins) {
      const [x, y, d] = this.cam.see(q.p), k = q.depth / d, inside = s >= q.span[0] && s <= q.span[1];
      const on = d > 40 && inside && x > -W && x < 2 * W && y > -H && y < 2 * H ? smooth(.42, .72, k) * (1 - smooth(1.5, 2.3, k)) * (q.place === 'first' ? 1 : smooth(q.span[0], q.span[0] + .3, s)) * (1 - smooth(q.span[1] - .3, q.span[1], s)) * (q.place === 'first' ? 1 : smooth(phone ? 30 : 50, phone ? 66 : 96, y - (q.stem ? q.stem : q.h / 2) * k)) : 0;
      // the first number stands there when the leading card has set down
      const shown = q.el.dataset.step === '1' ? on * smooth(1.7, 1.9, s) : on, shut = 1 - this.open, tx = x - q.x + q.shift[0] * shut * k, ty = y - q.y + q.shift[1] * shut * k;
      if (on > 0) {
        q.el.style.transformOrigin = q.el.dataset.step ? `0 ${q.stem}px` : '50% 50%';
        q.el.style.transform = Math.abs(tx) + Math.abs(ty) < .02 && Math.abs(k - 1) < 1e-4 ? 'none' : `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) scale(${k.toFixed(4)})`;
        clear.push([x + (q.el.dataset.step ? q.w / 2 * k : 0), y - (q.stem - q.h / 2) * k, q.w / 2 * k + 10, q.h / 2 * k + 6]);
      }
      if (shown !== q.seen) { q.el.style.opacity = shown.toFixed(3); q.el.style.visibility = shown || q.place === 'first' ? '' : 'hidden'; q.seen = shown; }
      q.el.classList.toggle('here', shown > .55);
    }
    stage.clear = clear;
    const [lx, ly, ld] = this.cam.see(this.lens.p), lk = this.lens.depth / ld, show = ld > 60 && lk < 9;
    this.lensEl.style.visibility = show ? '' : 'hidden';
    if (show) { const w = this.lens.w * lk / 620; this.lensEl.style.transform = `translate3d(${(lx - 310 * w).toFixed(1)}px,${(ly - 310 * w + (1 - this.open) * 90).toFixed(1)}px,0) scale(${w.toFixed(4)})`; }
    stage.draw(pose, W, H, cards, this.landed && s > .12 && s < 4.7);
  }
}
