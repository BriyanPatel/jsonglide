// The thin line with soft corners that leads from one place of the page to the next, as between the cards of a map.
//
//   data-road-out="bottom 30%"    a line leaves this element at its lower edge, 30% from the left
//   data-road-in="left 40%"       the line that left before ends here, at the left edge, 40% from the top
//   data-road-out="bottom 30% / bottom 12%"    the second one is for windows up to 900 px
//   data-road-out="... / none"    no line there
//   data-road-turn="80"           on the element where it ends: the line turns 80 px before it instead of half way
//
// An element can have both. Lines only turn at right angles. When a line comes into view, one magenta pulse runs along it.

const NS = 'http://www.w3.org/2000/svg', SOFT = 22;
type End = { x: number; y: number; side: string; lit: boolean };

function end(el: HTMLElement, text: string, box: DOMRect): End | null {
  const [wide, narrow] = text.split('/').map((t) => t.trim()), say = innerWidth <= 900 && narrow ? narrow : wide;
  if (say === 'none') return null;
  const [side, at = '50%'] = say.split(' '), r = el.getBoundingClientRect(), k = parseFloat(at) / 100;
  if (!r.width && !r.height) return null;
  // The line runs on a little under a lit object, so it meets the edge in every tilt.
  const lit = el.classList.contains('lit'), under = lit ? Math.min(90, (side === 'top' || side === 'bottom' ? r.height : r.width) * .2) : 0;
  const x = side === 'left' ? r.left + under : side === 'right' ? r.right - under : r.left + r.width * k, y = side === 'top' ? r.top + under : side === 'bottom' ? r.bottom - under : r.top + r.height * k;
  return { x: x - box.left, y: y - box.top, side, lit };
}

// Only right angles between the two ends.
function way(a: End, b: End, turn: number | null, width: number): number[][] {
  const up = (e: End) => e.side === 'top' || e.side === 'bottom', p = [a.x, a.y], q = [b.x, b.y];
  // A small step looks like a mistake. An object is wide enough to take the line where it comes from.
  if (up(a) && up(b) && Math.abs(a.x - b.x) < 90) { if (b.lit) q[0] = a.x; else if (a.lit) p[0] = b.x; if (a.lit || b.lit) return [p, q]; }
  if (up(a) && up(b)) { if (Math.abs(a.x - b.x) < 1.5) return [p, q]; const y = turn === null ? (a.y + b.y) / 2 : b.y - turn; return [p, [a.x, y], [b.x, y], q]; }
  if (up(a)) return [p, [a.x, b.y], q];
  if (up(b)) return [p, [b.x, a.y], q];
  const x = a.side === b.side ? (a.side === 'right' ? Math.min(width - 12, Math.max(a.x, b.x) + (turn ?? 48)) : Math.max(12, Math.min(a.x, b.x) - (turn ?? 48))) : (a.x + b.x) / 2;
  return [p, [x, a.y], [x, b.y], q];
}
function draw(p: number[][]) {
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(SOFT, la / 2, lc / 2);
    if (r < .5) { d += `L${b}`; continue; }
    d += `L${b[0] + (a[0] - b[0]) / la * r},${b[1] + (a[1] - b[1]) / la * r}Q${b} ${b[0] + (c[0] - b[0]) / lc * r},${b[1] + (c[1] - b[1]) / lc * r}`;
  }
  return `${d}L${p.at(-1)}`;
}

export function roads() {
  const page = document.getElementById('content')!, layer = document.createElement('div');
  layer.className = 'roads';
  layer.setAttribute('aria-hidden', 'true');
  page.append(layer);
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), ran = new Set<string>();
  const eye = new IntersectionObserver((seen) => {
    for (const e of seen) {
      const line = e.target as SVGElement, id = line.dataset.n!;
      if (!e.isIntersecting || ran.has(id) || calm.matches) continue;
      ran.add(id);
      const pulse = line.querySelector<SVGPathElement>('.road-pulse')!, long = Number(line.dataset.long), piece = Math.min(140, long * .4);
      pulse.style.strokeDasharray = `${piece} ${long * 2}`;
      pulse.animate({ strokeDashoffset: [piece, -long], opacity: [1, 1] }, { duration: Math.min(2200, 500 + long * 1.1), easing: 'cubic-bezier(.45, 0, .2, 1)' });
    }
  }, { rootMargin: '0px 0px -30% 0px', threshold: .15 });

  const lay = () => {
    const box = page.getBoundingClientRect(), points = [...page.querySelectorAll<HTMLElement>('[data-road-in], [data-road-out]')], lines: SVGElement[] = [];
    let from: End | null = null;
    for (const el of points) {
      if (el.dataset.roadIn !== undefined) {
        const to = end(el, el.dataset.roadIn, box);
        if (from && to) {
          const p = way(from, to, el.dataset.roadTurn ? Number(el.dataset.roadTurn) : null, box.width), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
          const x = Math.min(...xs) - 4, y = Math.min(...ys) - 4, w = Math.max(...xs) - x + 4, h = Math.max(...ys) - y + 4, d = draw(p);
          const svg = document.createElementNS(NS, 'svg');
          svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
          svg.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
          svg.dataset.n = String(lines.length);
          svg.dataset.long = String(Math.round(p.slice(1).reduce((n, q, i) => n + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]), 0)));
          for (const c of ['road-line', 'road-pulse']) { const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('class', c); svg.append(path); }
          lines.push(svg);
        }
        from = null;
      }
      if (el.dataset.roadOut !== undefined) from = end(el, el.dataset.roadOut, box);
    }
    eye.disconnect();
    layer.replaceChildren(...lines);
    lines.forEach((l) => eye.observe(l));
  };
  let asked = 0;
  const soon = () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(lay); };
  new ResizeObserver(soon).observe(page);
  document.fonts.ready.then(soon);
  lay();
}
