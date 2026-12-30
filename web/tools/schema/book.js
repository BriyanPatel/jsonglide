// The schemas of one check, ready to use: where each part is, what it is called, what refers to what,
// and what each keyword asks for. Nothing is fetched. What a reference needs and is not here is listed.

import { formats } from './formats.js';
import { kindOf, Num, same } from './json.js';
import { parts } from './numbers.js';
import { Pattern } from './pattern.js';
import { LIST, NULL, NUMBER, OBJECT, STRING, TRUE, FALSE } from '../../doc.js';

export const DRAFTS = [4, 6, 7, 2019, 2020];
const HOME = 'schema:///';       // the address of a schema that does not give one
export const HOMES = /^https?:\/\/json-schema\.org\/(?:draft\/(2019-09|2020-12)|draft-0([467]))\/schema#?$/;
export const draftOf = (address) => { const m = typeof address === 'string' && address.match(HOMES); return m ? Number(m[2] ?? m[1].slice(0, 4)) : null; };
export const nice = (address) => (address.startsWith(HOME) ? address.slice(HOME.length) || '#' : address);

// Where other schemas can be inside a schema, by the first draft that has the keyword.
const ONE = { additionalProperties: 4, not: 4, items: 4, additionalItems: 4, contains: 6, propertyNames: 6, if: 7, then: 7, else: 7, unevaluatedItems: 2019, unevaluatedProperties: 2019, contentSchema: 2019 };
const MANY = { allOf: 4, anyOf: 4, oneOf: 4, prefixItems: 2020, items: 4 };
const NAMED = { properties: 4, patternProperties: 4, definitions: 4, dependencies: 4, $defs: 2019, dependentSchemas: 2019 };
const TYPES = { null: 1 << NULL, boolean: (1 << TRUE) | (1 << FALSE), number: 1 << NUMBER, integer: 1 << NUMBER, string: 1 << STRING, array: 1 << LIST, object: 1 << OBJECT };
export const ANY = 127;
const OTHERS = 'type enum const minimum maximum exclusiveMinimum exclusiveMaximum multipleOf minLength maxLength pattern format required dependentRequired minProperties maxProperties minItems maxItems uniqueItems minContains maxContains $ref $dynamicRef $recursiveRef $schema $id id $anchor $dynamicAnchor $vocabulary $comment title description default examples'.split(' ');
// Whether a map has any word of JSON Schema.
export const speaks = (root) => root.size === 0 || OTHERS.some((k) => root.has(k)) || [ONE, MANY, NAMED].some((list) => Object.keys(list).some((k) => root.has(k)));
const SILENT = new Set(['$ref', '$schema', '$id', 'id', '$comment', 'title', 'description', 'default', 'examples', 'readOnly', 'writeOnly', 'definitions', '$defs']);

const escaped = (key) => key.replaceAll('~', '~0').replaceAll('/', '~1');
const address = (text, base) => { try { return new URL(text, base).href; } catch { return null; } };
const cut = (full) => { const at = full.indexOf('#'); return at < 0 ? [full, ''] : [full.slice(0, at), full.slice(at + 1)]; };

export class Book {
  constructor(job, ask) {
    this.job = job;
    this.ask = ask;              // looks at the document, see check.js
    this.shelf = new Map();      // address: { root, base, draft, anchors, moving, recursive, checks }
    this.at = new Map();         // part of a schema: { home, where }
    this.made = new Map();       // part of a schema: what it asks for
    this.refs = [];
    this.wrong = [];             // mistakes in the schemas: [address, what]
    this.missing = new Map();    // addresses that nobody has given: how many references want them
    this.beside = [];            // parts whose rules do not count, because old drafts look at nothing beside $ref
    this.unknown = new Set();    // values of `format` that nobody knows
    this.patterns = new Map();
    this.moves = false;          // whether a reference depends on the way that led to it
    this.dialects = new Set();   // values of $schema that are not known
  }

  // Puts a schema on the shelf. `draft` counts where the schema does not say.
  async add(root, { at = HOME, draft }) { await this.index([[root, this.open(root, at, draft), '']]); return this.shelf.get(cut(at)[0]); }

  open(root, at, draft) {
    const says = root instanceof Map ? root.get('$schema') : undefined, [base] = cut(at);
    const home = { root, base, draft: draftOf(says) ?? draft, anchors: new Map(), moving: new Map(), recursive: false, checks: true, forms: this.ask.formats };
    if (typeof says === 'string' && !draftOf(says)) home.says = address(says, base);
    if (!this.shelf.has(base)) this.shelf.set(base, home);
    return home;
  }

  // Notes the address of each part, and all references. `open`: [part, home, where].
  async index(open) {
    let n = 0;
    while (open.length) {
      if ((++n & 255) === 0 && this.job.due) await this.job.turn();
      let [part, home, where] = open.pop();
      if (!(part instanceof Map) || this.at.has(part)) continue;
      const says = part.get('$schema'), id = part.get(home.draft === 4 && draftOf(says) === null ? 'id' : draftOf(says) === 4 ? 'id' : '$id');
      const alone = (d) => d < 2019 && part.has('$ref');
      if (typeof id === 'string' && !alone(home.draft)) {
        const full = address(id, home.base);
        if (!full) this.wrong.push([`${nice(home.base)}#${where}`, `the address ${JSON.stringify(id)} cannot be read`]);
        else {
          const [base, name] = cut(full);
          // In old drafts an address with nothing but a name is an anchor.
          if (base !== home.base && !(home.draft < 2019 && id.startsWith('#'))) {
            if (part === home.root) { home.base = base; if (!this.shelf.has(base)) this.shelf.set(base, home); } else { home = this.open(part, base, home.draft); where = ''; }
          }
          if (name && home.draft < 2019) home.anchors.set(name, part);
        }
      }
      if (home.draft >= 2019) {
        if (typeof part.get('$anchor') === 'string') home.anchors.set(part.get('$anchor'), part);
        if (home.draft === 2020 && typeof part.get('$dynamicAnchor') === 'string') { home.anchors.set(part.get('$dynamicAnchor'), part); home.moving.set(part.get('$dynamicAnchor'), part); }
        if (home.draft === 2019 && part === home.root && part.get('$recursiveAnchor') === true) home.recursive = true;
        if (part.has('$dynamicRef') || part.has('$recursiveRef')) this.moves = true;
      }
      this.at.set(part, { home, where });
      for (const key of ['$ref', '$dynamicRef']) if (typeof part.get(key) === 'string') this.refs.push([part.get(key), home, `${where}/${key}`]);
      const has = (list, key) => part.has(key) && list[key] <= home.draft;
      for (const key in ONE) if (has(ONE, key)) open.push([part.get(key), home, `${where}/${key}`]);
      for (const key in MANY) if (has(MANY, key) && Array.isArray(part.get(key))) part.get(key).forEach((p, i) => open.push([p, home, `${where}/${key}/${i}`]));
      for (const key in NAMED) if (has(NAMED, key) && part.get(key) instanceof Map) for (const [name, p] of part.get(key)) open.push([p, home, `${where}/${key}/${escaped(name)}`]);
    }
  }

  // Looks up all references once, so that what is missing is known before the check. `find` answers
  // schemas that the page has itself.
  async settle(find) {
    for (let from = 0; from < this.refs.length;) {
      const list = this.refs.slice(from);
      from = this.refs.length;
      const wants = list.map(([ref, home]) => address(ref, home.base)).concat([...this.shelf.values()].map((h) => h.says)).filter(Boolean);
      for (const full of wants) if (!this.shelf.has(cut(full)[0])) for (const root of await find(cut(full)[0]) ?? []) await this.add(root, { at: root.get('$id') ?? root.get('id'), draft: 2020 });
    }
    for (const home of this.shelf.values()) if (home.says) {
      const words = this.shelf.get(cut(home.says)[0])?.root.get('$vocabulary');
      if (words instanceof Map) { const has = (end) => [...words.keys()].some((k) => end.test(k)); home.checks = has(/\/vocab\/validation$/); if (has(/\/vocab\/format-assertion$/)) home.forms = true; } else this.dialects.add(home.says);
    }
    let n = 0;
    for (const [ref, home, where] of this.refs) {
      if ((++n & 255) === 0 && this.job.due) await this.job.turn();
      const full = address(ref, home.base), [base] = cut(full ?? '');
      if (!full || !this.shelf.has(base)) { const name = full ? base : ref; this.missing.set(name, (this.missing.get(name) ?? 0) + 1); } else if (this.look(ref, home) === undefined) this.wrong.push([`${nice(home.base).replace(/#$/, '')}#${where}`, `nothing is at ${ref}`]);
    }
  }

  // The part a reference means: undefined when there is none, null when its schema is missing.
  look(ref, from) {
    const full = address(ref, from.base);
    if (!full) return null;
    const [base, name] = cut(full), home = this.shelf.get(base);
    if (!home) return null;
    if (name === '') return home.root;
    let path;
    try { path = decodeURIComponent(name); } catch { return undefined; }
    if (!path.startsWith('/')) return home.anchors.get(path);
    let part = home.root, now = home, where = '';
    for (const step of path.slice(1).split('/')) {
      const key = step.replaceAll('~1', '/').replaceAll('~0', '~');
      part = part instanceof Map ? part.get(key) : Array.isArray(part) && /^\d+$/.test(key) ? part[key] : undefined;
      if (part === undefined) return undefined;
      where += `/${step}`;
      const known = this.at.get(part);
      if (known) ({ home: now, where } = known);
    }
    // A place no keyword leads to is a schema all the same when something refers to it.
    if (part instanceof Map && !this.at.has(part)) this.at.set(part, { home: now, where });
    return part;
  }

  // Makes what each part asks for, so that mistakes are told before the check.
  async build() { let n = 0; for (const part of this.at.keys()) { if ((++n & 63) === 0 && this.job.due) await this.job.turn(); this.fill(this.of(part)); } }

  // A part, still empty when it is new. `build` fills it, so that deep schemas need no recursion.
  of(part, up, where) {
    if (typeof part === 'boolean') return { part, ready: true, simple: true, flat: true, rules: part ? [] : [{ key: 'false', where: `${up.where}/${where}`, on: ANY, test: () => 0 }], where: `${up.where}/${where}` };
    let c = this.made.get(part);
    if (!c) {
      if (!this.at.has(part)) this.at.set(part, { home: up.home, where: `${up.at}/${where}` });
      const { home, where: at } = this.at.get(part), whole = `${nice(home.base).replace(/#$/, '')}#${at}`;
      if (!(part instanceof Map)) { this.at.delete(part); this.wrong.push([whole, 'must be a schema, that is an object']); return this.of(true, { where: '' }, ''); }
      c = { part, home, at, where: whole, ready: false, rules: [], simple: true, flat: true };
      this.made.set(part, c);
    }
    return c;
  }

  fill(c) {
    if (c.ready) return c;
    c.ready = true;
    const { part, home } = c, { draft } = home;
    const wrong = (key, what) => { this.wrong.push([`${c.where}/${key}`, what]); };
    const child = (part, where) => this.of(part, c, where);
    const link = (key) => {
      const ref = part.get(key);
      if (ref === undefined) return undefined;
      if (typeof ref !== 'string') { wrong(key, 'must be a text'); return undefined; }
      const to = this.look(ref, home);
      const missing = to === null ? cut(address(ref, home.base) ?? ref)[0] : null;
      if (missing !== null && !this.missing.has(missing)) this.missing.set(missing, 1);
      return { ref, to: to === undefined || to === null ? null : child(to, key), missing };
    };
    c.ref = link('$ref');
    if (c.ref && draft < 2019) { if ([...part.keys()].some((k) => !SILENT.has(k))) this.beside.push(c.where); c.simple = c.flat = false; return c; }
    const get = (key, since, kind, what, till = 9999) => {
      const v = draft >= since && draft <= till ? part.get(key) : undefined;
      if (v === undefined || (typeof kind === 'function' ? kind(v) : kindOf(v) === kind)) return v;
      wrong(key, `must be ${what ?? (kind === 'object' || kind === 'number' ? `${kind === 'object' ? 'an' : 'a'} ${kind}` : `a ${kind}`)}, but is ${kindOf(v)}`);
      return undefined;
    };
    const rule = (key, on, test, want) => c.rules.push({ key, on, test, want, where: `${c.where}/${key}`, c });
    if (home.checks) this.asserts(c, get, rule, wrong);
    const format = get('format', 4, 'text', 'a text');
    if (format !== undefined && !Object.hasOwn(formats, format)) this.unknown.add(format);
    else if (format !== undefined && home.forms) rule('format', 1 << STRING, (i) => this.ask.form(i, formats[format], draft), format);

    // What looks at the same value once more.
    if (draft === 2020 && part.has('$dynamicRef')) {
      c.moving = link('$dynamicRef');
      const name = c.moving?.ref.split('#')[1], to = c.moving?.to;
      if (name && to?.home?.moving.get(name) === to.part) c.moving.name = name;
    }
    if (draft === 2019 && part.get('$recursiveRef') === '#') c.moving = { to: child(home.root, '$recursiveRef'), back: home.recursive };
    const schemas = (v) => Array.isArray(v) && v.length > 0;
    for (const key of ['allOf', 'anyOf', 'oneOf']) { const list = get(key, 4, schemas, 'a list of schemas'); if (list) c[key] = { list: list.map((p, i) => child(p, `${key}/${i}`)), rule: { key, on: ANY, want: list.length, where: `${c.where}/${key}`, c } }; }
    const one = (key, since, till) => { const v = part.get(key); return v === undefined || draft < since || draft > (till ?? 9999) ? null : child(v, key); };
    c.not = one('not', 4);
    if (c.not) c.notRule = { key: 'not', on: ANY, where: `${c.where}/not`, c };
    c.if = one('if', 7);
    if (c.if) { c.then = one('then', 7); c.else = one('else', 7); if (!c.then && !c.else && draft < 2019) c.if = null; }

    // What looks at the members of an object.
    const map = (key, since) => { const v = get(key, since, 'object', 'an object'); return v ? new Map([...v].map(([name, p]) => [name, child(p, `${key}/${escaped(name)}`)])) : null; };
    c.props = map('properties', 4);
    c.patterns = [...map('patternProperties', 4) ?? []].map(([source, to]) => [this.pattern(source, () => wrong('patternProperties', `${JSON.stringify(source)} is not a regular expression`)), to]).filter(([p]) => p);
    c.extra = one('additionalProperties', 4);
    c.names = one('propertyNames', 6);
    c.restProps = one('unevaluatedProperties', 2019);
    if (c.extra && !c.extra.part && typeof c.extra.part === 'boolean') c.extra.rules[0].key = 'additionalProperties';
    if (c.restProps && c.restProps.part === false) c.restProps.rules[0].key = 'unevaluatedProperties';
    // Keys that somebody asks about, by number.
    c.watch = new Map();
    const place = (name) => { if (!c.watch.has(name)) c.watch.set(name, c.watch.size); return c.watch.get(name); };
    const texts = (v) => Array.isArray(v) && v.every((t) => typeof t === 'string');
    c.needs = [];
    c.follow = [];
    if (home.checks) for (const name of new Set(get('required', 4, texts, 'a list of keys') ?? [])) c.needs.push({ name, at: place(name), rule: { key: 'required', want: name, where: `${c.where}/required`, c } });
    const list = (key, name, v) => { for (const other of v) c.needs.push({ name: other, at: place(other), when: place(name), rule: { key: 'dependentRequired', want: other, by: name, where: `${c.where}/${key}/${escaped(name)}`, c } }); };
    for (const [name, v] of (home.checks && get('dependentRequired', 2019, 'object', 'an object')) || []) if (texts(v)) list('dependentRequired', name, v); else wrong('dependentRequired', 'must have lists of keys');
    for (const [name, to] of map('dependentSchemas', 2019) ?? []) c.follow.push([place(name), to]);
    for (const [name, v] of get('dependencies', 4, 'object', 'an object') ?? []) if (texts(v)) list('dependencies', name, v); else if (typeof v === 'string' && draft === 4) list('dependencies', name, [v]); else c.follow.push([place(name), child(v, `dependencies/${escaped(name)}`)]);
    const size = (key, since = 4) => { if (!home.checks) return undefined; const v = get(key, since, (v) => v instanceof Num && !parts(v.raw).minus && parts(v.raw).e >= 0, 'a whole number from 0'); return v === undefined ? undefined : Number(v.raw); };
    const sizes = (least, most) => { const a = size(least), b = size(most); return a === undefined && b === undefined ? null : { least: a ?? 0, most: b ?? Infinity, few: { key: least, want: a, where: `${c.where}/${least}`, c }, many: { key: most, want: b, where: `${c.where}/${most}`, c } }; };
    c.keys = sizes('minProperties', 'maxProperties');
    c.object = !!(c.props || c.patterns.length || c.extra || c.names || c.watch.size || c.keys);

    // What looks at the items of a list.
    const items = part.get('items'), old = Array.isArray(items) && draft < 2020;
    if (Array.isArray(items) && !old) wrong('items', 'must be one schema. A list of them is called prefixItems since draft 2020-12');
    const first = draft === 2020 ? get('prefixItems', 2020, schemas, 'a list of schemas') : old ? items : null;
    c.first = (first ?? []).map((p, i) => child(p, `${old ? 'items' : 'prefixItems'}/${i}`));
    c.rest = old ? one('additionalItems', 4, 2019) : items === undefined || Array.isArray(items) ? null : child(items, 'items');
    if (c.rest?.part === false) c.rest.rules[0].key = 'tooMany';
    c.contains = one('contains', 6);
    if (c.contains) { const least = size('minContains', 2019) ?? 1, most = size('maxContains', 2019) ?? Infinity; Object.assign(c, { least, most, fewRule: { key: 'contains', want: least, where: `${c.where}/contains`, c }, manyRule: { key: 'maxContains', want: most, where: `${c.where}/maxContains`, c } }); }
    c.restItems = one('unevaluatedItems', 2019);
    if (c.restItems?.part === false) c.restItems.rules[0].key = 'unevaluatedItems';
    c.size = sizes('minItems', 'maxItems');
    c.unique = home.checks && get('uniqueItems', 4, 'boolean') === true ? { key: 'uniqueItems', where: `${c.where}/uniqueItems`, c } : null;
    c.list = !!(c.first.length || c.rest || c.contains || c.size || c.unique);

    c.flat = !(c.ref || c.moving || c.allOf || c.anyOf || c.oneOf || c.not || c.if);
    c.simple = c.flat && !c.object && !c.list && !c.restProps && !c.restItems;
    return c;
  }

  // Keywords that are answered by looking at the value itself.
  asserts(c, get, rule, wrong) {
    const { part, home: { draft } } = c, { ask } = this;
    const types = get('type', 4, (v) => [v].flat().every((t) => typeof t === 'string' && t in TYPES) && (!Array.isArray(v) || v.length > 0), `one of ${Object.keys(TYPES).join(', ')}, or a list of these`);
    if (types !== undefined) {
      const list = [types].flat(), on = list.reduce((a, t) => a | TYPES[t], 0), whole = list.includes('integer') && !list.includes('number');
      rule('type', ANY, (i, t) => ((on >> t) & 1 && (!whole || t !== NUMBER || ask.whole(i, draft)) ? 1 : 0), list);
      c.types = c.rules.at(-1);
    }
    for (const key of ['enum', 'const']) {
      const v = key === 'enum' ? get(key, 4, 'list', 'a list of values') : part.has('const') && draft >= 6 ? [part.get('const')] : undefined;
      if (v === undefined) continue;
      const known = new Set(v.map(same)), large = v.some((w) => w instanceof Map || Array.isArray(w));
      rule(key, ANY, (i, t) => (t < LIST || large ? ask.among(i, t, known) : 0), v);
      if (large) c.rules.at(-1).slow = known;
    }
    const number = (key, since, ok, till) => { const v = get(key, since, 'number', 'a number', till); if (v) rule(key, 1 << NUMBER, (i) => (ok(ask.compare(i, v.raw)) ? 1 : 0), v.raw); };
    const under = part.get('exclusiveMinimum') === true && draft === 4, over = part.get('exclusiveMaximum') === true && draft === 4;
    const names = [['minimum', under ? (d) => d > 0 : (d) => d >= 0, under], ['maximum', over ? (d) => d < 0 : (d) => d <= 0, over]];
    for (const [key, ok, strict] of names) { number(key, 4, ok); if (strict && part.has(key)) c.rules.at(-1).key = key === 'minimum' ? 'exclusiveMinimum' : 'exclusiveMaximum'; }
    if (draft === 4) for (const key of ['exclusiveMinimum', 'exclusiveMaximum']) get(key, 4, 'boolean', 'true or false in draft 4');
    number('exclusiveMinimum', 6, (d) => d > 0);
    number('exclusiveMaximum', 6, (d) => d < 0);
    const step = get('multipleOf', 4, (v) => v instanceof Num && parts(v.raw).digits && !parts(v.raw).minus, 'a number above 0');
    if (step) rule('multipleOf', 1 << NUMBER, (i) => ask.multiple(i, step.raw), step.raw);
    const size = (key, ok) => { const v = get(key, 4, (v) => v instanceof Num && !parts(v.raw).minus && parts(v.raw).e >= 0, 'a whole number from 0'); if (v) { const n = Number(v.raw); rule(key, 1 << STRING, (i) => (ok(ask.long(i), n) ? 1 : 0), n); } };
    size('minLength', (n, least) => n >= least);
    size('maxLength', (n, most) => n <= most);
    const source = get('pattern', 4, 'text', 'a text');
    if (source !== undefined) {
      const p = this.pattern(source, () => wrong('pattern', `${JSON.stringify(source)} is not a regular expression`));
      if (p) { rule('pattern', 1 << STRING, (i) => ask.fits(i, p), source); c.rules.at(-1).pattern = p; }
    }
  }

  pattern(source, wrong) {
    if (!this.patterns.has(source)) this.patterns.set(source, new Pattern(source));
    const p = this.patterns.get(source);
    if (p.wrong) { wrong(); return null; }
    return p;
  }
}
