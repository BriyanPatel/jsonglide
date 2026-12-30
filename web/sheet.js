// Sheets at the bottom edge of a narrow screen.

import { narrow } from './bits.js';

export const follow = (trail, p, t) => { trail.push({ x: p.x, y: p.y, t }); while (trail.length > 2 && t - trail[0].t > 80) trail.shift(); };
// The speed a hand had when it let go, or null when it rested before.
export function speed(trail, t, rest, least = 0) {
  const a = trail?.[0], b = trail?.at(-1);
  if (!a || b.t - a.t <= least || t - b.t >= rest) return null;
  return { vx: (b.x - a.x) / (b.t - a.t) * 1000, vy: (b.y - a.y) / (b.t - a.t) * 1000 };
}

// A sheet at the bottom edge follows the finger and can be caught on its way. Pulled far enough or
// thrown down, it leaves. `grow` gives the way up to something that can use it, and `grow.rest` may say
// where it comes to rest.
export function sheet(el, head, leave, grow) {
  let hold = null;
  head.addEventListener('pointerdown', (e) => {
    if (!narrow.matches || e.button || hold || e.clientY < el.getBoundingClientRect().top) return;
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, from: new DOMMatrix(getComputedStyle(el).transform).m42, moved: false, trail: [], grown: grow?.size() ?? 0 };
  });
  head.addEventListener('pointermove', (e) => {
    if (e.pointerId !== hold?.id) return;
    const dy = e.clientY - hold.y;
    if (!hold.moved) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(e.clientX - hold.x)) return;
      hold.moved = true;
      hold.y = e.clientY;
      head.setPointerCapture(e.pointerId);
      el.style.transition = 'none';
      grow?.follow(true);
      return;
    }
    follow(hold.trail, { x: 0, y: e.clientY }, e.timeStamp);
    // First what it has grown by, then the sheet itself. Past its top it only gives a little.
    let y = hold.from + dy;
    if (grow) { const size = Math.max(0, Math.min(grow.most(), hold.grown - y)); grow.set(size); y += size - hold.grown; }
    el.style.transform = `translateY(${y < 0 ? -12 * (1 - Math.exp(y / 60)) : y}px)`;
    hold.down = y;
  });
  const end = (e) => {
    if (e.pointerId !== hold?.id) return;
    const h = hold;
    hold = null;
    if (!h.moved) return;
    // The click that ends a drag is not a click.
    const swallow = (c) => { if (head.contains(c.target)) { c.stopPropagation(); c.preventDefault(); } };
    addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', swallow, { capture: true }), 60);
    const v = speed(h.trail, e.timeStamp, 60)?.vy ?? 0;
    grow?.follow(false);
    el.style.transition = '';
    void el.offsetHeight;
    const gone = e.type === 'pointerup' && h.down > 0 && (v > 500 || (v > -100 && h.down > el.offsetHeight * 0.4));
    if (gone) leave();
    else grow?.set(grow.rest ? grow.rest(v) : v < -300 || (v < 300 && grow.size() > grow.most() / 2) ? grow.most() : 0);
    el.style.transform = '';
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
}
