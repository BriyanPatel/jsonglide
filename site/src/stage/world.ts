// The places on the map, and the cards, lines and shadows that stand there.
import real from './cards.json';
import { Camera, type Card, type Line, type Pose } from './gl';

const faces = real.near as number[][], fields = real.land as number[][];
const face = (i: number) => faces[i].slice(2, 6);

// A line of the map: only right angles, with soft corners.
export function route(p: number[][], r = 22): number[][] {
  const out: number[][] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), q = Math.min(r, la / 2, lc / 2);
    if (!q) continue;
    const s = [b[0] + ((a[0] - b[0]) / la) * q, b[1] + ((a[1] - b[1]) / la) * q], e = [b[0] + ((c[0] - b[0]) / lc) * q, b[1] + ((c[1] - b[1]) / lc) * q];
    for (let k = 0; k <= 8; k++) { const t = k / 8, m = (1 - t) * (1 - t), n = 2 * t * (1 - t), o = t * t; out.push([m * s[0] + n * b[0] + o * e[0], m * s[1] + n * b[1] + o * e[1], b[2] ?? 1]); }
  }
  out.push(p[p.length - 1]);
  return out;
}

// The land: the app's own arrangement of real cards, column by column, as far as the mist.
export const CLEAR = { x: 3300, y: 8900, w: 4900, h: 1500 }, SPOT = { x: 1500, y: 9000 };
export function land(small: boolean, START: number, trunk: number, stops: Card[]) {
  const END = small ? 9500 : 15500, wide = small ? 6 : 12;
  const near: Card[] = [], far: Card[] = [], plates: number[][] = [], lines: Line[] = [];
  // Beside the first part of the line the ground is open: there the leading card flies.
  // The features and the cards that stand for a number keep the ground around them clear.
  const free = (x: number, y: number) => y < 1850 && x > trunk - 750 && x < trunk - 10 || Math.abs(x - CLEAR.x) < CLEAR.w && Math.abs(y - CLEAR.y) < CLEAR.h || stops.some((s) => Math.abs(x - s.x - 40) < 330 && y > s.y - 330 && y < s.y + 640);
  let seed = 7; const roll = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // The register stands thin where the camera passes low and closes up towards the mist. A light always goes with all that hangs on it.
  const heads = fields.filter(([w, , , , , , sx]) => w > 165 && (Math.abs(sx - 915) < 12 || Math.abs(sx - 1653) < 12)).map((f) => [f[6], f[7]]);
  const thin = (sx: number, sy: number, col: number, from: number) => {
    let top = 0; for (const [hx, hy] of heads) if ((hx < 1300) === (sx < 1623) && hy <= sy + 14 && hy > top) top = hy;
    const y = from - top, r = Math.abs(Math.sin(top * 12.9898 + col * 78.233 + Math.round(from) * .137) * 43758.5453) % 1;
    return r > (y < 1500 ? .26 : y < 2900 ? .5 : y < 5200 ? .8 : .66);
  };
  const sets = [{ x: 889, from: 907, to: 1620, top: 32, h: 1992 }, { x: 1627, from: 1645, to: 2360, top: 32, h: 2071 }];
  for (let col = -wide; col < wide; col++) {
    const set = sets[((col % 2) + 2) % 2], X = col * 742 - set.x + trunk;
    let y = START + set.h + roll() * 240;
    const from = y - set.h;
    while (y < END + set.h) {
      const put = (sx: number, sy: number) => [sx + X, y - (sy - set.top)];
      fields.forEach(([w, h, u, v, uw, vh, sx, sy]) => {
        if (sx < set.from || sx > set.to) return;
        const [cx, cy] = put(sx + w / 2, sy + h / 2); if (free(cx, cy) || cy > END || thin(sx, sy, col, y)) return;
        const c: Card = { x: cx, y: cy, z: 0, w, h, t: 15, uv: [u, v, uw, vh], tex: 1, r: 9, long: 1.5 };
        (cy < 4200 ? near : far).push(c);
      });
      real.plates.forEach(([px, py, w, h]) => { if (px < set.from || px > set.to) return; const [cx, cy] = put(px + w / 2, py + h / 2); if (!free(cx, cy) && !thin(px, py + 9, col, y)) plates.push([cx, cy, w / 2, h / 2, 14, .085]); });
      if (y < 7000) for (const l of real.lines as number[][][]) {
        const [lx, ly] = l[0]; if (lx < set.x - 4 || lx > set.to || (lx < set.x + 4 && l.length < 4)) continue;
        const [cx, cy] = put(lx, ly); if (free(cx, cy) || thin(lx, l[l.length - 1][1], col, y)) continue;
        lines.push({ points: route(l.filter((p) => p[2] !== undefined || l.indexOf(p) === 0 || l.indexOf(p) === l.length - 1).map(([a, b]) => put(a, b)), 10), width: 1.6, tone: 0 });
      }
      y += set.h * -1 + 2 * set.h;
    }
    lines.push({ points: [[set.x + X, from], [set.x + X, Math.abs(set.x + X - CLEAR.x) < CLEAR.w ? CLEAR.y - CLEAR.h - 60 : Math.min(y, 9000)]], width: 1.6, tone: 0 });
  }
  return { cards: [...near, ...far], split: near.length, plates, lines };
}

// ---- the places

export type Frame = { W: number; H: number; phone: boolean };
const from = (x: number, y: number, d: number, p: number, yaw: number, o: Partial<Pose> = {}): Pose => {
  const a = p * Math.PI / 180, b = yaw * Math.PI / 180;
  return { x: x - Math.sin(b) * Math.sin(a) * d, y: y - Math.cos(b) * Math.sin(a) * d, z: Math.cos(a) * d, p, yaw, roll: 0, f: 2, sx: 0, sy: 0, fog0: 2600, fog1: 9000, fd: d, fa: 0, ...o };
};
// Where the line leaves the stage for the next section, as a share of its width. See .exit in world.css.
export const EXIT = (phone: boolean) => (phone ? .8 : .78);
// `scenes` are the features that follow the numbers: compare, check, or only one of them (features.json).
export function places({ W, H, phone }: Frame, scenes: string[]) {
  const first = from(0, 0, 2 * H, 20, 0, { fog0: 2.15 * H, fog1: 4.6 * H, fd: 2 * H - 50, fa: 9 });
  const numbers: Pose = phone
    ? { x: -150, y: 1050, z: 820, p: 80.5, yaw: 9, roll: 0, f: 1.25, sx: 0, sy: 0, fog0: 1900, fog1: 8800, fd: 1350, fa: 9 }
    : { x: -420, y: 1060, z: 700, p: 79.5, yaw: 13, roll: 0, f: 1.35, sx: 0, sy: 0, fog0: 1900, fog1: 8800, fd: 1300, fa: 13 };
  const spot = from(SPOT.x, SPOT.y, 2 * H, 25, -5.5, { fog0: 2.4 * H, fog1: 6 * H, fd: 2 * H - 60, fa: 0 });
  const compare = spot, check = scenes.length < 2 ? spot : from(SPOT.x + (phone ? 1.5 : 1.15) * W, SPOT.y - 120, 2 * H, 25, 5, { fog0: 2.4 * H, fog1: 6 * H, fd: 2 * H - 60, fa: 0 });
  const near = (p: Pose, dx: number, dy: number, dz: number, dp = 0, dyaw = 0): Pose => ({ ...p, x: p.x + dx, y: p.y + dy, z: p.z + dz, p: p.p + dp, yaw: p.yaw + dyaw });
  return {
    home: { first, numbers, compare, check },
    // Where the camera is after so many windows of scrolling. Between two holds it travels, in a hold it only drifts.
    keys: [
      [0, first], [.22, near(first, 0, 16, -30)], [1.95, near(numbers, -20, -90, 6, -.4)], [2.35, numbers], [3.0, near(numbers, 30, 170, -6)],
      ...(scenes.length ? [[4.55, near(spot, -10, -30, 26, 0, -1.2)], [5.0, spot], [5.5, near(spot, 14, 26, -30, 0, 1.4)]] : []),
      ...(scenes.length > 1 ? [[6.85, check], [7.6, near(check, 10, 20, -26, 0, -1.2)]] : []),
    ] as [number, Pose][],
  };
}

const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
export function poseAt(keys: [number, Pose][], s: number): Pose {
  let i = 0; while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
  const [a, p] = keys[i], [b, q] = keys[i + 1], t = Math.min(1, Math.max(0, (s - a) / (b - a)));
  const long = b - a > 1, k = long ? ease(t) : t, out = {} as Pose;
  for (const n of Object.keys(p) as (keyof Pose)[]) out[n] = p[n] + (q[n] - p[n]) * k;
  // On the way the camera sinks down between the cards, looks ahead and opens the lens.
  if (long) { const m = Math.sin(Math.PI * Math.min(1, t * 1.06)) ** 2, first = i < 2; out.z -= m * (first ? 430 : 260); out.p += m * (first ? 13 : 7); out.fd += m * (first ? -120 : 0); out.fa += m * (first ? 3 : 5); }
  return out;
}

export type Spot = { x: number; y: number; w: number };
// The cards of the first view. The spots are places in the window, so the words and the cards always fit together.
export function opening(cam: Camera, f: Frame, room: Spot, open: number) {
  const at = (x: number, y: number, z: number) => cam.hit(x, y, z), out: Card[] = [];
  const add = (i: number, x: number, y: number, z: number, width: number, o: Partial<Card> = {}) => {
    const p = at(x, y, z), depth = cam.see(p)[2], w = (width * depth) / cam.F, k = w / faces[i][0];
    const c: Card = { x: p[0], y: p[1], z, w, h: faces[i][1] * k, t: 15 * Math.max(.75, k), uv: face(i), tex: 0, r: 9.5 * k, ...o }; out.push(c); return c;
  };
  const { W, H, phone } = f, late = 1 - open;
  const hero = add(0, room.x, room.y, (phone ? 20 : 40) + 150 * late, room.w, { rx: -5 - 5 * late, ry: 5.5 + 6 * late, rz: -1.6 - 2 * late, seam: 1, keen: .94, ...(phone ? { long: -.62, soft: .8 } : {}) });
  hero.t *= phone ? 1.7 : 2.1;
  if (phone) return { cards: out, hero, root: add(3, W * .3, H * .93 + Math.max(0, 790 - H) * .95, 0, 196), pos: null as Card | null };
  const root = add(3, W * .163, H * .735, 3, Math.min(268, W * .19));
  const pos = add(5, W * .505, H * .84, 3, Math.min(150, W * .108));
  add(6, W * .885, H * .172, 3, Math.min(156, W * .11));
  return { cards: out, hero, root, pos };
}

// One card leads the way to the numbers: it flies ahead of the camera, over open ground, and sets down as the first of the four.
export function leading(cam: Camera, keys: [number, Pose][], { W, H, phone }: Frame, s: number, home: Card): Card {
  const t = Math.min(1, Math.max(0, (s - .3) / .62)), come = 1 - (1 - t) ** 3, u = Math.min(1, Math.max(0, (s - 1.12) / .78)), down = u * u * u * (u * (6 * u - 15) + 10);
  if (down >= 1) return home;
  const pose = poseAt(keys, s); cam.set(pose, W, H);
  const p = cam.far(W * (phone ? .5 : .39), H * (-.42 + .9 * come), phone ? 1150 : 1020), m = (a: number, b: number) => a + (b - a) * down;
  return { ...home, x: m(p[0], home.x), y: m(p[1], home.y), z: m(Math.max(60, p[2]), home.z), rx: m(pose.p - 14 - 16 * (1 - come), home.rx!), ry: m(7 + 5 * (1 - come), 0), rz: m(-pose.yaw - 3, home.rz!), t: m(26, home.t), keen: .94 };
}

export function comparing(cam: Camera, f: Frame, lock: number, lift: number) {
  const { W, H, phone } = f, k = phone ? (W * 1.62) / 1180 : Math.min(W * .665, H * 1.12) / 1180, w = 1180 * k, h = 740 * k;
  const c = phone ? cam.hit(W * .87, H * .685, 0) : cam.hit(W * .405 + w * .5, H * .5, 0), away = 1 - lock;
  const low: Card = { x: c[0] - 40 * k - 90 * away, y: c[1] - 34 * k - 70 * away, z: 0, w, h, t: 17 * k, uv: [0, 0, 1, 1], tex: 3, r: 15 * k };
  const top: Card = { x: c[0] + 60 * away, y: c[1] + 46 * away, z: 17 * k + 16 + 170 * away, w, h, t: 19 * k, uv: [0, 0, 1, 1], tex: 2, r: 15 * k, on: { z: 17 * k + .5, clip: [low.x, low.y, w / 2, h / 2] } };
  const cw = 282 * k, z = top.z + top.t, up = 26 + 74 * lift; // it rises towards the eye, so it stays over its own place
  const lit: Card = { x: top.x + (230 / 1180 - .5) * w + up * .045, y: top.y - (355.5 / 740 - .5) * h - up * .46, z: z + up, w: cw, h: cw * 630 / 634, t: 21 * k, rx: -6, ry: 6, rz: -1.6, uv: [0, 0, 1, 1], tex: 4, r: 11 * k, seam: 1, keen: 1, on: { z: z + .5, clip: [top.x, top.y, w / 2 - 1, h / 2 - 1] } };
  return { cards: [low, top, lit], panel: top, low };
}
export function checking(cam: Camera, f: Frame) {
  const { W, H, phone } = f, k = phone ? (W * 1.62) / 1180 : Math.min(W * .665, H * 1.12) / 1180, w = 1180 * k, h = 740 * k;
  const c = phone ? cam.hit(W * .87, H * .685, 0) : cam.hit(W * .405 + w * .5, H * .5, 0);
  const panel: Card = { x: c[0], y: c[1], z: 0, w, h, t: 22 * k, uv: [0, 0, 1, 1], tex: 5, r: 15 * k };
  return { cards: [panel], panel };
}
// A card that stands up for a number. The same card each time, further and further away.
export const TOP = 160;
export const stop = (i: number, p: number[], yaw: number, phone = false): Card => {
  const n = [1, 2, 1, 2][i], [w, h] = faces[n], a = 36, A = a * Math.PI / 180, B = yaw * Math.PI / 180, back = Math.cos(A) * h * .5;
  return { x: p[0] - Math.sin(B) * back + (phone ? w * .3 : 0), y: p[1] - Math.cos(B) * back, z: TOP - 6 - Math.sin(A) * h * .5, w, h, t: 17, rx: a, ry: 0, rz: -yaw, uv: face(n), tex: 0, r: 10, seam: 1, keen: .82 };
};
