// Keeps the text of the map and the text of the document the same while both can change.
// Nothing here knows VS Code or the page, so it can be tested alone.
//
// `base` is the text both sides had last. `others` is what happened to the document since then,
// and what the map has more than `base` is an edit made on the map. At most one edit is on its way.
// An edit goes into the document only where nobody else changed anything. Otherwise the document
// stays as it is, the map follows it, and the person is told.
//
// A change is { at, del, put }: at this place, that many letters go and these come. Places count
// UTF-16 units, as VS Code does.

export function apply(text, changes) {
  for (const { at, del, put } of changes) text = text.slice(0, at) + put + text.slice(at + del);
  return text;
}

// The one change that makes `b` from `a`. It never cuts through a pair of units or a line end.
export function difference(a, b) {
  const most = Math.min(a.length, b.length);
  let at = 0;
  while (at < most && a.charCodeAt(at) === b.charCodeAt(at)) at++;
  while (at > 0 && inside(a, at, b)) at--;
  let tail = 0;
  while (tail < most - at && a.charCodeAt(a.length - 1 - tail) === b.charCodeAt(b.length - 1 - tail)) tail++;
  while (tail > 0 && (cuts(a, a.length - tail) || cuts(b, b.length - tail))) tail--;
  return { at, del: a.length - tail - at, put: b.slice(at, b.length - tail) };
}
const cuts = (t, i) => {
  if (i <= 0 || i >= t.length) return false;
  const before = t.charCodeAt(i - 1), after = t.charCodeAt(i);
  return (before === 13 && after === 10) || (before >= 0xd800 && before < 0xdc00 && after >= 0xdc00 && after < 0xe000);
};
const inside = (a, at, b) => cuts(a, at) || cuts(b, at);

// The lines a change touches. Another change on the same lines counts as one in the same place.
function lines(text, { at, del }) {
  const next = text.indexOf('\n', at + del);
  return { from: text.lastIndexOf('\n', at - 1) + 1, to: next < 0 ? text.length : next };
}

// Where an edit goes after other changes, or null when one of them was made in the same place.
export function moved(text, edit, changes) {
  let { from, to } = lines(text, edit), by = 0;
  for (const c of changes) {
    if (c.at + c.del < from) { const more = c.put.length - c.del; from += more; to += more; by += more; } else if (c.at <= to) return null;
  }
  return { ...edit, at: edit.at + by };
}

export class Sync {
  // send({ version, at, del, put }) puts an edit into the document. show(text) gives the map a new
  // text. lost(text) tells about an edit that was not made. want() asks for `settle` in a moment.
  constructor({ send, show, lost, want }) { Object.assign(this, { send, show, lost, want }); }

  open(text, version) {
    this.doc = this.base = this.map = text.toWellFormed();
    this.version = version;
    this.others = [];
    this.flight = null;          // the text of the map that was sent
    this.showing = 0;            // texts on their way to the map
    this.held = false;           // a value is being typed on the map
  }

  get calm() { return !this.flight && !this.others.length && !this.showing && this.map === this.base; }

  // The document changed. `own` when it was the edit sent from here.
  changed(changes, version, own) {
    this.doc = apply(this.doc, changes).toWellFormed();
    this.version = version;
    if (!own) { this.others.push(...changes); this.want(); return; }
    const sent = this.flight, more = this.map !== sent;
    this.flight = null;
    if (this.doc === sent) { this.base = sent; this.others = []; if (more) this.#put(); return; }
    // VS Code wrote it in its own way, or others had changed something elsewhere.
    if (more) this.#lose(); else this.#follow();
  }

  // The edit was not taken. With `stale` the document had changed meanwhile, so it is tried again.
  refused(stale) {
    if (!this.flight) return;
    const again = this.map === this.flight;
    this.flight = null;
    if (stale && again) this.#put(); else this.#lose();
  }

  // The map has another text after an edit there. `late` when a new text was already on its way to
  // the map, which replaces the edit.
  mapped(text, late) {
    if (late || this.showing) { this.lost(''); return; }
    if (text === this.map) return;
    this.map = text;
    if (!this.flight) this.#put(); else if (this.others.length) this.#lose();
  }
  shown() { this.showing--; this.want(); }

  hold(on) { this.held = on; if (!on) this.want(); }

  // Gives the map what is new in the document, when nothing else is going on.
  settle() { if (this.others.length && !this.held && !this.flight && !this.showing && this.map === this.base) this.#follow(); }

  #put() {
    const edit = moved(this.base, difference(this.base, this.map), this.others);
    if (!edit) { this.#lose(); return; }
    this.flight = this.map;
    this.send({ version: this.version, ...edit });
  }
  #lose() {
    const edit = difference(this.base, this.map), { from, to } = lines(this.base, edit);
    this.lost(this.map.slice(from, to + edit.put.length - edit.del));
    this.#follow();
  }
  #follow() {
    this.flight = null;
    this.base = this.map = this.doc;
    this.others = [];
    this.showing++;
    this.show(this.doc);
  }

  // Where a place in the text of the map is in the document now.
  place(at) {
    for (const c of this.others) if (c.at <= at) at = Math.max(c.at, at + c.put.length - c.del);
    return at;
  }
}

// The core counts bytes. For text of plain ASCII both are the same.
export function unitsAt(text, byte, bytes) {
  if (bytes === text.length) return byte;
  let i = 0;
  for (let n = 0; i < text.length && n < byte; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n++; else if (c < 0x800) n += 2; else if (c >= 0xd800 && c < 0xdc00) { n += 4; i++; } else n += 3;
  }
  return i;
}
export function bytesAt(text, at, bytes) {
  if (bytes === text.length) return at;
  let n = 0;
  for (let i = 0; i < at && i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n++; else if (c < 0x800) n += 2; else if (c >= 0xd800 && c < 0xdc00) { n += 4; i++; } else n += 3;
  }
  return n;
}
