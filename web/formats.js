// File formats beside JSON. Each has a small description in formats/, which the build collects, and
// its code in a folder of the same name, which the worker unpacks on first use.

import { formats } from './formats/index.js';

export { formats };
const HEAD = 16384;              // bytes looked at to recognise a file by what is in it
const JSONS = ['json', 'geojson'];

export const ending = (name) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
export const without = (name) => ([...JSONS, 'txt', ...formats.flatMap((f) => f.ends)].includes(ending(name)) ? name.slice(0, name.lastIndexOf('.')) : name);

// The formats a text looks like, the most likely first. What starts like JSON is JSON unless a
// format is nearly sure.
export function likely(data) {
  if (!formats.length) return [];
  const head = new TextDecoder().decode(new Uint8Array(data, 0, Math.min(HEAD, data.byteLength)));
  const sure = /^\s*[[{]/.test(head) ? 0.9 : 0.5;
  return formats.map((f) => ({ f, by: f.fits?.(head, data.byteLength <= HEAD) ?? 0 })).filter(({ by }) => by >= sure).sort((a, b) => b.by - a.by).map(({ f }) => f);
}

// The format of a file, or null for JSON. The name decides when it says something.
export function formatOf(name, data) {
  const end = ending(name);
  if (JSONS.includes(end)) return null;
  return formats.find((f) => f.ends.includes(end)) ?? likely(data)[0] ?? null;
}

// JSON on disk is UTF-8, but some Windows programs write UTF-16. That one is turned into UTF-8.
export function plainBytes(buffer) {
  const b = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  const wide = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : null;
  return wide ? new TextEncoder().encode(new TextDecoder(wide).decode(buffer)).buffer : buffer;
}
