// Puts the page together: index.html is the frame, each section stands in parts/<name>.html.
// Used by vite.config.ts for the build and by scripts/numbers.mjs for the check of the words.
//
//   <!-- part: find -->                         the file parts/find.html
//   <!-- if: editor --> ... <!-- /if -->        only when features.json has it switched on (also: unless)
//   <!-- each: can --> ... <!-- /each -->       once for each entry, with {{.title}}, {{.text}} ...
//   {{editor.title}}                            a word from features.json
//   {{time_1k}}  {{loc_blood|lines}}            a number from numbers.json
//   {{logo}}                                     the logo, from parts/logo.svg
//   <x-picture name="table" w="3200" h="2000" alt="...">   both themes of src/pictures/<name>-light|dark.avif
//   <x-lit picture="table" ...> or <x-lit>...</x-lit>      a thick, lit object, see src/look.css

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { features } from './features.mjs';

const site = join(import.meta.dirname, '..');
export const escape = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export const partNames = (html) => [...html.matchAll(/<!-- part: ([\w-]+) -->/g)].map((m) => m[1]);

function templates(html, data) {
  const look = (path, own) => (path.startsWith('.') ? own?.[path.slice(1)] : path.split('.').reduce((o, k) => o?.[k], data));
  const fill = (text, own) => text.replace(/\{\{(\.?[a-z]\w*(?:\.\w+)*)\}\}/g, (all, path) => {
    if (!path.includes('.')) return all;
    const value = look(path, own);
    if (value === undefined || value === null) throw new Error(`parts: nothing is called {{${path}}}`);
    return escape(value);
  });
  // The innermost condition first, so one can stand inside another.
  const when = (text, own) => {
    for (let last; last !== text;) { last = text; text = text.replace(/[ \t]*<!-- (if|unless): ([\w.]+) -->\n?((?:(?!<!-- (?:if|unless): )[\s\S])*?)[ \t]*<!-- \/\1 -->\n?/g, (_, word, path, body) => (!!look(path, own) === (word === 'if') ? body : '')); }
    return text;
  };
  html = html.replace(/[ \t]*<!-- each: ([\w.]+) -->\n?([\s\S]*?)[ \t]*<!-- \/each -->\n?/g, (_, path, body) => {
    const list = look(path);
    if (!Array.isArray(list)) throw new Error(`parts: features.mjs has no list "${path}"`);
    return list.map((own) => fill(when(body, own), own)).join('');
  });
  return fill(when(html));
}

const read = (text) => Object.fromEntries([...text.matchAll(/([a-z][\w-]*)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? '']));

// A picture for each theme. Only the one that is shown is loaded. `phone="780x1160"` adds <name>-phone-<theme>.avif for narrow windows.
function picture({ name, w, h, alt = '', phone, now }) {
  return ['light', 'dark'].map((t) => {
    const file = (n) => { const f = `/src/pictures/${n}-${t}.avif`; if (!existsSync(join(site, f))) throw new Error(`The picture ${f} is missing`); return f; };
    const [pw, ph] = phone ? phone.split('x') : [];
    return `<picture class="in-${t}">${phone ? `<source media="(max-width: 680px)" srcset="${file(`${name}-phone`)}" width="${pw}" height="${ph}">` : ''}<img src="${file(name)}" width="${w}" height="${h}"${now === undefined ? ' loading="lazy"' : ''} decoding="async" alt="${alt}"></picture>`;
  }).join('');
}
function lit(a, inside) {
  const slab = (face, name) => `<div class="${name}"><div class="lit-face">${face}</div></div>`;
  const back = a.behind ? slab(picture({ name: a.behind, w: a.w, h: a.h }), 'lit-slab lit-back') : '';
  return `<div class="lit${a.class ? ` ${a.class}` : ''}"${a.id ? ` id="${a.id}"` : ''}${a.style ? ` style="${a.style}"` : ''}${Object.keys(a).filter((k) => k.startsWith('data-')).map((k) => ` ${k}="${a[k]}"`).join('')}><div class="lit-body">${back}${slab(a.picture ? picture({ ...a, name: a.picture }) : inside.trim(), 'lit-slab')}</div></div>`;
}

export function assemble(html) {
  const { data, wrong, list } = features();
  const words = JSON.parse(readFileSync(join(site, 'src/title.json'), 'utf8'));
  const names = partNames(html), all = existsSync(join(site, 'parts')) ? readdirSync(join(site, 'parts')) : [];
  for (const n of names) if (!all.includes(`${n}.html`)) wrong.push(`parts/${n}.html is missing`);
  html = html.replace(/^[ \t]*<!-- part: ([\w-]+) -->/gm, (_, n) => (all.includes(`${n}.html`) ? readFileSync(join(site, `parts/${n}.html`), 'utf8').trimEnd() : ''));
  html = html.replace('<!-- parts: css -->', names.filter((n) => existsSync(join(site, `src/parts/${n}.css`))).map((n) => `<link rel="stylesheet" href="/src/parts/${n}.css">`).join('\n'));
  html = templates(html, data);
  html = html.replace(/<x-lit([^>]*)>([\s\S]*?)<\/x-lit>/g, (_, a, inside) => lit(read(a), inside)).replace(/<x-picture([^>]*)>/g, (_, a) => picture(read(a)));
  html = html.replaceAll('{{logo}}', readFileSync(join(site, 'parts/logo.svg'), 'utf8').trim());
  html = html.replaceAll('{{title}}', escape(words.title.join(' '))).replaceAll('{{line}}', escape(words.line)).replaceAll('{{browser}}', escape(words.browser)).replaceAll('{{search}}', escape(words.search)).replaceAll('{{feature_list}}', JSON.stringify(list));
  return { html, wrong };
}
