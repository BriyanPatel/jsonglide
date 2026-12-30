// Small things every part of the page uses.

export const $ = (id) => document.getElementById(id);
export const count = (n) => n.toLocaleString('en-GB');
export const several = (n, one, many = one + 's') => `${count(n)} ${n === 1 ? one : many}`;
export const bytes = (n) => n < 1000 ? several(n, 'byte') : n < 1e6 ? `${(n / 1e3).toFixed(1)} KB` : `${(n / 1e6).toFixed(1)} MB`;
export const keep = { get(k) { try { return localStorage.getItem('atlas.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('atlas.' + k, v); } catch { /* private mode */ } } };

// An element with properties or attributes, and what goes into it. Text stays text.
export function el(tag, about = {}, ...inside) {
  const made = document.createElement(tag);
  for (const [k, v] of Object.entries(about)) if (k in made) made[k] = v; else made.setAttribute(k, v);
  made.append(...inside);
  return made;
}

// A line in the list of keys.
export const keyLine = ([keys, what]) => el('div', {}, el('dt', {}, ...[keys].flat().map((k) => el('kbd', { textContent: k }))), el('dd', { textContent: what }));

// The sign of a meaning as the map draws it: plus, minus, dot or exclamation mark.
export const signs = { added: 'Added', removed: 'Removed', changed: 'Changed', attention: 'Look here' };
export const signOf = (mark, name = signs[mark]) => el('span', name ? { className: 'sign', 'data-mark': mark, role: 'img', 'aria-label': name } : { className: 'sign', 'data-mark': mark, 'aria-hidden': 'true' });

// The same conditions as in style.css.
const when = (query) => globalThis.matchMedia?.(query);
export const compact = when('(max-width: 860px), (max-height: 500px) and (pointer: coarse)');
export const narrow = when('(max-width: 559.98px)');
export const finger = when('(pointer: coarse)');
export const still = when('(prefers-reduced-motion: reduce)');
