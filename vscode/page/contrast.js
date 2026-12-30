// The colours of the map for the high contrast themes. The page has a light and a dark set. What is
// close to the ground becomes the ground, and the rest moves away from it until it is easy to see.

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const bright = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
export const contrast = (a, b) => { const x = bright(a), y = bright(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const FAINT = 1.35;              // below this a colour is a surface and not a line or a letter
const WANTED = 7;

function away(color, ground, end) {
  let c = color;
  for (let share = 0; contrast(c, ground) < WANTED && share <= 1; share += 0.05) c = color.map((v) => v + (end - v) * share);
  return c;
}

export function strong(theme, light) {
  const ground = light ? [1, 1, 1] : [0, 0, 0], end = light ? 0 : 1;
  const was = theme.ground.slice(0, 3);
  const palette = theme.palette.slice();
  for (let i = 0; i < palette.length; i += 4) {
    const a = palette[i + 3];
    if (a === 0) continue;
    const c = [0, 1, 2].map((k) => Math.min(1, palette[i + k] / a));
    // Tints lie over other things and only get stronger.
    const share = a < 0.95 ? Math.min(0.6, a * 1.6) : 1;
    const to = a >= 0.95 && contrast(c, was) < FAINT ? ground : away(c, ground, end);
    for (let k = 0; k < 3; k++) palette[i + k] = to[k] * share;
    palette[i + 3] = share;
  }
  const hex = (text) => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16) / 255);
  const css = (c) => `#${c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
  return {
    ...theme, palette, ground: [...ground, 1], miniGround: [...ground, 1], halo: css(ground),
    inks: theme.inks.map((ink) => css(away(hex(ink), ground, end))),
  };
}
