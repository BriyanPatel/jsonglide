// Mouse, touch and keys on a live map. A finger moving up or down still scrolls the page.

import { calm, type Message } from '../engine';

type Hands = { send: (m: Message) => void; touched?: () => void; picked?: () => number | undefined };

export function hands(host: HTMLElement, { send, touched, picked }: Hands) {
  const zoom = (by: number, x: number, y: number, soft: boolean) => send({ t: 'zoom', by, x, y, smooth: soft && !calm.matches });
  const fingers = new Map<number, { x: number; y: number }>();
  let moved = 0, apart = 0, trail: { x: number; y: number; at: number }[] = [];
  const place = (e: PointerEvent | WheelEvent | MouseEvent) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onMap = (e: Event) => !(e.target as Element).closest('.panel, .zoom, #start-map');
  host.addEventListener('pointerdown', (e) => {
    if (!onMap(e) || e.button) return;
    touched?.();
    host.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, place(e));
    moved = 0;
    apart = 0;
    trail = [];
    send({ t: 'stop' });
  });
  host.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId), now = place(e);
    if (!was) { if (e.pointerType === 'mouse') send({ t: 'hover', ...now }); return; }
    fingers.set(e.pointerId, now);
    const dx = now.x - was.x, dy = now.y - was.y;
    if (fingers.size === 1) {
      moved += Math.hypot(dx, dy);
      if (moved < 4) return;
      host.classList.add('dragging');
      send({ t: 'pan', dx, dy });
      trail.push({ ...now, at: e.timeStamp });
      if (trail.length > 6) trail.shift();
    } else {
      moved = 99;
      const [a, b] = [...fingers.values()], gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (apart) zoom(gap / apart, (a.x + b.x) / 2, (a.y + b.y) / 2, false);
      apart = gap;
    }
  });
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    host.classList.remove('dragging');
    apart = 0;
    if (e.type === 'pointercancel' || fingers.size) return;
    if (moved < 4) { send({ t: 'tap', ...place(e), twice: false, plus: false, finger: e.pointerType === 'touch' }); return; }
    const a = trail[0], b = trail.at(-1);
    if (a && b && b.at > a.at && e.timeStamp - b.at < 60 && !calm.matches) {
      const t = (b.at - a.at) / 1000;
      send({ t: 'glide', vx: (b.x - a.x) / t, vy: (b.y - a.y) / t });
    }
  };
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);
  host.addEventListener('pointerleave', () => { send({ t: 'hover', x: -1e6, y: -1e6 }); });
  host.addEventListener('dblclick', (e) => { if (onMap(e)) send({ t: 'tap', ...place(e), twice: true, plus: true, finger: false }); });
  // Only a pinch zooms. A plain wheel belongs to the page.
  host.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const p = place(e);
    zoom(Math.exp(-e.deltaY * 0.01), p.x, p.y, false);
  }, { passive: false });
  const ways: Record<string, number> = { ArrowUp: 0, ArrowDown: 1, ArrowLeft: 2, ArrowRight: 3 };
  host.addEventListener('keydown', (e) => {
    if (e.target !== host || e.metaKey || e.ctrlKey || e.altKey) return;
    const go = (m: Message) => { e.preventDefault(); send(m); };
    if (e.key in ways) go({ t: 'walk', dir: ways[e.key] });
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoom(1.5, host.clientWidth / 2, host.clientHeight / 2, true); }
    else if (e.key === '-') { e.preventDefault(); zoom(1 / 1.5, host.clientWidth / 2, host.clientHeight / 2, true); }
    else if (e.key === 'f' || e.key === 'F') go({ t: 'fit' });
    else if (e.key === 'Enter' && picked?.() !== undefined) go({ t: 'select', value: picked!(), show: 2 });
    else if (e.key === 'Escape') go({ t: 'select', value: -1, show: 0 });
  });
}
