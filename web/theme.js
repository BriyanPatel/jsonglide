// Colours of the map. The order of the styles and inks is the one in core/scene.blood.

const light = {
  ground: '#e8eff1', miniGround: '#f4f8f8', halo: 'rgba(232,239,241,0.92)',
  land: 'rgba(0,92,134,0.06)', rail: '#9db3bb', route: '#b01c66', card: '#fdfefd', cardLine: '#b7c8ce', far: '#86a3ae',
  rule: '#dce6e8', hover: 'rgba(24,88,116,0.07)', sel: 'rgba(176,28,102,0.13)', hit: 'rgba(232,170,30,0.24)', now: 'rgba(232,170,30,0.62)',
  title: '#142a33', key: '#4b6570', text: '#1b6b51', number: '#1b5a9e', bool: '#8f5300', none: '#667c85', link: '#5f7680', quiet: '#667c85', accent: '#b01c66',
  knob: '#fdfefd', knobLine: '#8ea7b0', knobMark: '#3c5661', pin: '#d99a13', pinNow: '#b01c66', sheet: '#f3f7f7', view: 'rgba(20,42,51,0.05)',
  added: '#14804a', removed: '#b8321a', changed: '#6b46c8', attention: '#a85a00',
};

const dark = {
  ground: '#0c161b', miniGround: '#101d23', halo: 'rgba(12,22,27,0.9)',
  land: 'rgba(132,204,226,0.045)', rail: '#3d5863', route: '#ff78b4', card: '#15242b', cardLine: '#2f4752', far: '#4a6a77',
  rule: '#22363f', hover: 'rgba(160,215,232,0.08)', sel: 'rgba(255,120,180,0.19)', hit: 'rgba(240,190,70,0.20)', now: 'rgba(240,190,70,0.46)',
  title: '#e4eff2', key: '#9db4bd', text: '#85d3b3', number: '#8abfff', bool: '#ecbc6d', none: '#82979f', link: '#93a9b2', quiet: '#82979f', accent: '#ff78b4',
  knob: '#1a2d35', knobLine: '#557380', knobMark: '#c6d8de', pin: '#f0be46', pinNow: '#ff78b4', sheet: '#122027', view: 'rgba(228,239,242,0.06)',
  added: '#5fd596', removed: '#ff8e76', changed: '#b9a3ff', attention: '#ffb454',
};

function rgba(color) {
  if (color.startsWith('#')) {
    const n = parseInt(color.slice(1), 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  }
  const [r, g, b, a] = color.match(/[\d.]+/g).map(Number);
  return [r / 255, g / 255, b / 255, a];
}

// The marks a tool puts on the map, in the order of core/marks.blood. style.css has the same colours.
const MARKS = ['added', 'removed', 'changed', 'attention'];
const MARK = 32, TINT = 0.17;    // first style of the marks, opacity of a marked row

const none = 'rgba(0,0,0,0)';

function styles(c) {
  const bars = [c.text, c.number, c.bool, c.none, c.link];
  return [
    [c.land], [c.rail], [c.route], [c.card, c.cardLine], [c.far], [c.rule], [c.hover], [c.sel], [c.hit], [c.now],
    [c.title], [c.key], ...bars.map((b) => [b]), [c.knob, c.knobLine], [c.cardLine, c.knobMark], [c.knobMark], [none, c.accent],
    [c.pin, c.card], [c.pinNow, c.card], [c.bool], [c.sheet, c.cardLine], [c.view, c.key], [c.far], [none, c.knobLine],
  ];
}

export function mapTheme(name) {
  const c = name === 'dark' ? dark : light;
  const palette = new Float32Array(128 * 4);
  const paint = ([fill, stroke], i) => {
    for (const [k, color] of [[0, fill], [1, stroke ?? fill]]) {
      const [r, g, b, a] = rgba(color);
      palette.set([r * a, g * a, b * a, a], (i * 2 + k) * 4);
    }
  };
  styles(c).forEach(paint);
  // Bars stand for text, so they are lighter than the text itself.
  for (let i = 10; i <= 16; i++) for (let k = 0; k < 8; k++) palette[i * 8 + k] *= i === 10 ? 0.75 : 0.5;
  MARKS.forEach((m, i) => {
    paint([c[m]], MARK + i);
    for (let k = 0; k < 8; k++) palette[(MARK + i) * 8 + k] *= TINT;
    paint([c[m]], MARK + 4 + i);
    paint([none, c[m]], MARK + 8 + i);
  });
  paint([c.card], MARK + 12);
  return {
    ground: rgba(c.ground), miniGround: rgba(c.miniGround), palette, halo: c.halo,
    inks: [c.text, c.number, c.bool, c.none, c.link, c.key, c.title, c.quiet, c.accent],
  };
}

export function svgStyle(name) {
  const c = name === 'dark' ? dark : light;
  return `text{font:12px "Spline Sans Mono",ui-monospace,Menlo,Consolas,monospace;white-space:pre}.g{fill:${c.ground}}.l{fill:${c.land}}.r{fill:none;stroke:${c.rail};stroke-width:1.25}` +
    `.c{fill:${c.card};stroke:${c.cardLine}}.h{stroke:${c.rule}}.t{fill:${c.title};font-weight:600}.k{fill:${c.key}}.q{fill:${c.quiet}}.s{fill:${c.text}}.n{fill:${c.number}}.b{fill:${c.bool}}.u{fill:${c.none}}`;
}
