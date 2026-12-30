// Names for types and fields, made from the keys of a document.

// Letters and digits that Go, Rust, Kotlin and TypeScript all take in a name. The rest parts words.
const GAP = /[^\p{L}\p{Nd}]+|[\u{10000}-\u{10ffff}]/gu;
const LONGEST = 60;

export function words(key) {
  const all = key.slice(0, 200).normalize('NFC').replace(/([\p{Ll}\p{Nd}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}(?!s(?!\p{Ll}))\p{Ll})/gu, '$1 $2').replace(GAP, ' ').split(' ').filter(Boolean);
  const out = [];
  let long = 0;
  for (const w of all) { if (out.length && long + w.length > LONGEST) break; out.push(w.slice(0, LONGEST)); long += w.length; }
  return out;
}

// A change of case can leave accents of their own behind, which a name must not have.
const clean = (name) => name.normalize('NFC').replace(/[^\p{L}\p{Nd}_]/gu, '');
const big = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();
export const pascal = (list) => clean(list.map(big).join(''));
export const camel = (list) => clean(list.map((w, i) => (i ? big(w) : w.toLowerCase())).join(''));
export const snake = (list) => clean(list.map((w) => w.toLowerCase()).join('_'));
// Go writes short forms in capitals.
const SHORT = new Set('acl api ascii cpu css dns eof guid html http https id ip json qps ram rpc sla smtp sql ssh tcp tls ttl udp ui uid uri url utf8 uuid vm xml xmpp xsrf xss'.split(' '));
export const go = (list) => clean(list.map((w) => (SHORT.has(w.toLowerCase()) ? w.toUpperCase() : big(w))).join(''));

const ONE = { people: 'person', children: 'child', men: 'man', women: 'woman', indices: 'index', vertices: 'vertex', matrices: 'matrix', feet: 'foot', geese: 'goose', mice: 'mouse', teeth: 'tooth', leaves: 'leaf', shelves: 'shelf', caches: 'cache', movies: 'movie', cookies: 'cookie', aliases: 'alias', statuses: 'status', viruses: 'virus', buses: 'bus', bonuses: 'bonus', campuses: 'campus', canvases: 'canvas', biases: 'bias', analyses: 'analysis', axes: 'axis', quizzes: 'quiz', series: 'series', species: 'species', news: 'news', gas: 'gas', bias: 'bias', alias: 'alias', atlas: 'atlas', canvas: 'canvas', aws: 'aws', sms: 'sms', https: 'https', dns: 'dns', css: 'css' };
function one(w) {
  const l = w.toLowerCase();
  const to = Object.hasOwn(ONE, l) ? ONE[l] : /(ss|us|is)$/.test(l) || l.length < 3 ? l : /[^aeiou]ies$/.test(l) && l.length > 4 ? `${l.slice(0, -3)}y` : /(ss|sh|ch|x|zz)es$/.test(l) ? l.slice(0, -2) : /[a-z]s$/.test(l) ? l.slice(0, -1) : l;
  return to === l ? w : to;
}
// `order items` is one `order item`.
export const singular = (list) => (list.length ? [...list.slice(0, -1), one(list.at(-1))] : list);

// Gives names out once each. Type names that differ only in case would be one file for Kotlin.
export class Names {
  constructor(taken = [], blind = false) { this.blind = blind; this.taken = new Set(taken.map((n) => this.like(n))); }
  like(name) { return this.blind ? name.toLowerCase() : name; }
  free(name) { return !this.taken.has(this.like(name)); }
  give(name, ...others) {
    let got = [name, ...others].find((n) => this.free(n));
    for (let i = 2; !got; i++) if (this.free(`${name}${i}`)) got = `${name}${i}`;
    this.taken.add(this.like(got));
    return got;
  }
}

// The name for a shape that is used under several keys: the one they share, or what their last words
// have in common, or the first.
export function shared(uses) {
  const [first, ...rest] = uses;
  let n = first.length;
  for (const u of rest) { let k = 0; while (k < Math.min(n, u.length) && u.at(-1 - k).toLowerCase() === first.at(-1 - k).toLowerCase()) k++; n = k; }
  return n && n < first.length ? first.slice(-n) : first;
}
