import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, bytesAt, difference, moved, Sync, unitsAt } from '../../page/sync.js';

let seed = 7;
const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
const pick = (list) => list[random(list.length)];

test('one change makes the new text, and cuts no letter in two', () => {
  const some = ['a', '\r\n', '\n', '😀', '😁', 'é', '"', '1'];
  for (let i = 0; i < 20000; i++) {
    const make = () => Array.from({ length: random(9) }, () => pick(some)).join('');
    const a = make(), b = make(), d = difference(a, b);
    assert.equal(apply(a, [d]), b);
    for (const at of [d.at, d.at + d.del]) assert.ok(!/^[\udc00-\udfff]/.test(a.slice(at)) && !(a[at] === '\n' && a[at - 1] === '\r'), JSON.stringify([a, b, d]));
  }
});

test('bytes and letters lead to the same place', () => {
  const text = '{"é":"日本😀","x":1}', whole = new TextEncoder().encode(text);
  for (const at of [0, 2, 3, 6, 8, 10, 15, text.length]) {
    const bytes = new TextEncoder().encode(text.slice(0, at)).length;
    assert.equal(bytesAt(text, at, whole.length), bytes);
    assert.equal(unitsAt(text, bytes, whole.length), at);
  }
});

test('an edit moves with changes elsewhere, and stops at a change on its own line', () => {
  const text = 'one\ntwo\nthree\n', edit = { at: 4, del: 3, put: '2' };
  assert.deepEqual(moved(text, edit, [{ at: 0, del: 3, put: 'first' }]), { at: 6, del: 3, put: '2' });
  assert.deepEqual(moved(text, edit, [{ at: 9, del: 1, put: '' }]), edit);
  assert.equal(moved(text, edit, [{ at: 7, del: 0, put: '!' }]), null);
  assert.equal(moved(text, edit, [{ at: 0, del: 5, put: '' }]), null);
});

// VS Code, the page and its worker with a delay between them, and people who write on both sides. Each
// number that somebody writes is used once. In the end both sides are the same, and every edit of the
// map is in the document, or was changed there on purpose, or was reported.
function live({ rush, rounds }) {
  let made = 0, told = 0;
  for (let round = 0; round < rounds; round++) {
    let doc = Array.from({ length: 5 }, (_, i) => `"k${i}": ${i}`).join(',\n'), version = 1, core = doc, next = 100, reading = null;
    const toMap = [], toCode = [], toCore = [], events = [], mine = [], gone = new Set();
    let lost = 0;
    const hold = () => sync.hold(reading !== null);
    const sync = new Sync({ send: (e) => toCode.push(e), lost() { lost++; }, want() {}, show: (text) => toCore.push({ show: text }) });
    sync.open(doc, version);
    const write = (text) => {
      const at = pick([...text.matchAll(/\d+(?=,|$)/gm)]), put = String(next++);
      gone.add(at[0]);
      return { at: at.index, del: at[0].length, put };
    };
    const code = (e, own) => { doc = apply(doc, [e]); version++; toMap.push({ changes: [e], version, own }); };
    const steps = {
      person() { code(write(doc), false); },
      hand() { toCore.push({ hand: true }); },
      code() { const e = toCode.shift(); if (e) if (e.version === version) code(e, true); else toMap.push({ refused: true }); },
      map() { const m = toMap.shift(); if (m) if (m.refused) sync.refused(true); else sync.changed(m.changes, m.version, m.own); },
      core() {
        const m = toCore.shift();
        if (!m) return;
        if (m.show !== undefined) { core = m.show; events.push('type'); }
        if (m.hand) { const e = write(core); mine.push(e.put); core = apply(core, [e]); events.push('map'); }
        if (m.read) m.read(core);
      },
      page() {
        if (reading) { if (reading.text !== undefined) { const { text, late } = reading; reading = null; sync.mapped(text, late); hold(); } return; }
        const e = events.shift();
        if (e === 'type') sync.shown();
        if (e === 'map') { const r = reading = { late: sync.showing > 0 }; hold(); toCore.push({ read: (text) => { r.text = text; } }); }
      },
      settle() { sync.settle(); },
    };
    const work = ['code', 'map', 'core', 'page', 'settle'];
    for (let i = 0; i < 40; i++) { steps[random(100) < rush ? pick(['person', 'hand']) : pick(work)](); }
    for (let i = 0; i < 80; i++) for (const s of work) steps[s]();
    assert.equal(sync.doc, doc);
    assert.equal(core, doc);
    assert.ok(sync.calm);
    made += mine.length; told += lost;
    const missing = mine.filter((n) => !doc.includes(n) && !gone.has(n));
    assert.ok(missing.length === 0 || lost > 0, `${missing} vanished in round ${round}`);
  }
  return { made, told };
}
test('both sides write at any moment: nothing is lost without a word', () => {
  live({ rush: 30, rounds: 8000 });
  // With a little time between them nearly every edit finds its place.
  const { made, told } = live({ rush: 4, rounds: 8000 });
  assert.ok(told < made / 3, `${made} edits, ${told} reported`);
});

test('VS Code writes other line ends than the page: the map takes the text of the document', () => {
  const sent = [], shown = [];
  const sync = new Sync({ send: (e) => sent.push(e), show: (t) => shown.push(t), lost: assert.fail, want() {} });
  sync.open('[1]\r\n', 1);
  sync.mapped('[\n1\n]\r\n', false);
  const { at, del, put } = sent[0];
  sync.changed([{ at, del, put: put.replaceAll('\n', '\r\n') }], 2, true);
  assert.deepEqual(shown, ['[\r\n1\r\n]\r\n']);
});
