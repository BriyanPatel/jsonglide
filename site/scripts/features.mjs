// Reads src/features.json and gives the parts of the page what is true today: only what is switched on, and nothing
// about the app that the app in app-copy/ does not have. The markup stands in parts/*.html, see src/parts/README.md.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asCsv } from './app-samples.mjs';

const site = join(import.meta.dirname, '..');

// How each feature shows itself in the app.
const signs = {
  compare: "title: 'Compare two files'", odd: "title: 'Check the data'", jq: "title: 'Filter with jq'", types: "title: 'Make types'", schema: "title: 'JSON Schema'",
  jsonl: "name: 'JSON Lines'", yaml: "name: 'YAML'", csv: "name: 'CSV'", xml: "name: 'XML'", table: "title: 'Table'", tree: "title: 'Tree'",
};

// The same few lights in each format, cut from the sample file itself: a line before the light on the card, the light, and what follows.
function samples() {
  const [head, ...rows] = asCsv().trim().split('\n').map((l) => l.split(',')), at = 12, lights = rows.slice(at - 2, at + 2).map((r) => Object.fromEntries(head.map((k, i) => [k, r[i]])));
  const cut = (lines, n) => ({ before: lines.slice(0, n).map((l) => `${l}\n`).join(''), line: lines[n], after: lines.slice(n + 1).map((l) => `\n${l}`).join('') });
  const one = Object.entries(lights[2]).slice(0, 5), number = (k, v) => (['id', 'period', 'height'].includes(k) ? Number(v) : v);
  return {
    csv: cut([head, ...rows.slice(at - 1, at + 3)].map((r) => r.slice(0, 6).join(',')), 2),
    jsonl: cut(lights.map((l) => JSON.stringify(Object.fromEntries(Object.entries(l).slice(0, 5).map(([k, v]) => [k, number(k, v)])))), 2),
    yaml: cut([`  lon: ${lights[1].lon}`, ...one.slice(0, 4).map(([k, v], i) => `${i ? '  ' : '- '}${k}: ${v}`)], 2),
    xml: cut([`<light>`, ...one.slice(0, 4).map(([k, v]) => `  <${k}>${v}</${k}>`)], 2),
  };
}

export function features() {
  const data = JSON.parse(readFileSync(join(site, 'src/features.json'), 'utf8'));
  const { works } = data, wrong = [];
  const has = (name) => { if (!(name in works)) throw new Error(`features.json does not know the feature "${name}"`); return works[name]; };
  const all = (needs = []) => needs.every(has);
  // The text that is true today.
  const say = (value, where) => {
    if (typeof value === 'string') return value;
    const pick = value.find((v) => all(v.needs));
    if (!pick) throw new Error(`features.json has no text for "${where}"`);
    const now = (pick.unless ?? []).filter(has);
    if (now.length) wrong.push(`features.json: "${pick.text}" is not true any more, because this works now: ${now.join(', ')}. Write a new text for "${where}".`);
    return pick.text;
  };

  // The app says itself what it can do. A feature that is switched on must be in it.
  const app = readFileSync(join(site, 'app-copy/index.html'), 'utf8');
  const absent = Object.entries(signs).filter(([name, sign]) => works[name] && !app.includes(sign)).map(([name]) => name);
  if (absent.length) wrong.push(`features.json says this works, but the app in app-copy/ does not have it: ${absent.join(', ')}. Take the new app first: npm run take-app`);

  const { also, lead, can, cannot, ways, questions, film } = data;
  const pictures = JSON.parse(readFileSync(join(site, 'src/app-picture.json'), 'utf8'));
  const holds = (t) => all(t.needs) && !(t.unless ?? []).some(has);
  const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);
  const formats = also.parts.filter(([need]) => has(need)).map(([, text]) => text);

  // Each line of "What it can do" has a picture of the app, and the part of the picture it is about.
  const shown = can.filter(holds).map((t, i) => {
    const box = pictures.boxes[t.at ?? t.view];
    if (!box) wrong.push(`features.json: the pictures of the app have no part "${t.at ?? t.view}"`);
    return { ...t, n: i, box: (box ?? [0, 0, 1, 1]).join(' ') };
  });
  const views = [...new Set(['app', ...shown.map((t) => t.view)])].map((view) => ({
    view, on: view === 'app' ? 'on' : '', alt: view === 'app' ? data.app.alt : `The app: ${shown.find((t) => t.view === view).title}`,
  }));

  const terminal = holds(ways.command) ? ways.command : null, editor = holds(ways.editor) ? ways.editor : null;
  if (editor && !/^https:/.test(editor.href)) wrong.push('features.json: the VS Code extension has no address');
  if (works.film) for (const f of [film.file, film.poster, film.captions]) if (f && !existsSync(join(site, 'public', f))) wrong.push(`features.json: the film is on, but public/${f} is missing`);

  const leads = lead.filter(holds), of = (id) => leads.find((t) => t.id === id) ?? null;
  return {
    wrong, works,
    list: [...leads.map((t) => t.where), ...shown.map((t) => t.title)],
    // What parts/*.html can use: {{name.field}}, <!-- if: name -->, <!-- each: name -->.
    data: {
      also: formats.length ? { text: `${also.before} ${list(formats)}.` } : null,
      compare: of('compare'), check: of('check'), scenes: { names: leads.map((t) => t.id).join(' ') },
      // The same features by name, for sections that show each in its own way: {{does.jq.title}}. The first one with the source is "app".
      does: { ...Object.fromEntries(shown.map((t) => [t.view, t])), appAlt: data.app.alt }, works, sample: samples(),
      can: shown, views, shot: { w: pictures.w, h: pictures.h },
      cannot: cannot.filter(holds), questions: questions.map(({ q, a }) => ({ q, a: say(a, q) })),
      ways: terminal || editor ? { both: terminal && editor ? 'both' : 'one' } : null, terminal, editor,
      film: works.film ? film : null,
    },
  };
}
