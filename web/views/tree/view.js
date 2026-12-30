// The document as an indented tree. Which branches are open is kept by the core, so it is still so
// after a look at the map. The selected value is the place of the keys, as on the map.
import { el } from '../../bits.js';

const TURN = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg>';

export async function open(stage, app, { chooser, Field, flags, rowHeight, signs, tint, twice }) {
  const box = el('div', { className: 'tree', role: 'tree', tabIndex: 0, 'aria-label': 'Tree' });
  stage.replaceChildren(box);
  const work = (call, args) => app.work.start('views/tree/work.js', call, args, { doc: false });
  const own = chooser(app);
  let at = -1;                   // the row of the selected value, -1 when there is none or it is hidden
  let chosen = -1;               // the selected value
  let going = false;             // `at` is on its way to a row whose value is not known yet
  let again = 0;
  let levels = 0;                // how many steps of indentation fit

  const field = new Field(box, {
    high: rowHeight(26),
    ask: (from, n) => work('rows', { from, count: n }),
    draw,
    came: () => { if (going) go(at); },
  });

  function draw(row, r, i) {
    row.className = 'tree-row';
    if (!r) { row.replaceChildren(); row.removeAttribute('role'); return; }
    const f = flags(r.flags), deep = Math.min(r.depth, levels);
    row.id = `tree-${i}`;
    row.setAttribute('role', 'treeitem');
    row.setAttribute('aria-level', r.depth + 1);
    row.setAttribute('aria-posinset', r.place + 1);
    row.setAttribute('aria-setsize', r.among);
    row.setAttribute('aria-selected', String(r.value === chosen));
    if (f.holds) row.setAttribute('aria-expanded', String(f.open)); else row.removeAttribute('aria-expanded');
    row.style.setProperty('--deep', deep);
    tint(row, f);
    const turn = el('span', { className: 'turn' });
    if (f.holds) turn.innerHTML = TURN;
    row.replaceChildren(
      // Deeper rows than fit say how deep they are.
      ...(deep < r.depth ? [el('span', { className: 'far', textContent: r.depth, title: `Level ${r.depth + 1}` })] : []),
      turn,
      el('span', { className: r.keyed ? 'key' : 'key place', textContent: r.keyed && r.name === '' ? '""' : r.name }),
      ...(f.repeated ? [el('span', { className: 'again', textContent: 'again', title: 'This key appears more than once in its object' })] : []),
      el('span', { className: `value t${f.type}`, textContent: r.text }),
      ...signs(f.open ? { ...f, inner: null, inside: false } : f),
    );
  }

  function mark() {
    field.touch();
    if (at >= 0 && field.get(at)) box.setAttribute('aria-activedescendant', `tree-${at}`); else box.removeAttribute('aria-activedescendant');
  }
  // To a row, and its value becomes the selected one as soon as it is known.
  function go(i) {
    if (!field.total) return;
    at = Math.max(0, Math.min(i, field.total - 1));
    const r = field.get(at);
    going = !r;
    field.show(at);
    if (!r) return;
    if (r.value !== chosen) { chosen = r.value; own.pick(chosen); }
    mark();
  }
  async function turn(what, a, show) {
    let now;
    try { now = await work('turn', { what, a, value: chosen }); } catch (error) {
      if (error.stopped === undefined) throw error;
      // The core was not ready. Without a beginning there would be nothing to see.
      if (what === 0 && !field.over) again = setTimeout(() => turn(0), 300);
      return;
    }
    clearTimeout(again);
    going = false;
    at = now.at;
    if (now.size !== field.total || what < 4) { field.size(now.size, what === 0); field.renew(true); }
    if (show && at >= 0) field.show(at);
    mark();
    return now;
  }
  // Closing a branch around the selected value selects the branch, or nothing would be selected in sight.
  async function flip(r, deep) {
    const had = at;
    const now = await turn(deep ? 2 : 1, r.value);
    if (now && had >= 0 && now.at < 0) { chosen = r.value; own.pick(chosen); turn(4, chosen); }
  }

  const rowOf = (e) => { const i = [...field.drawn].find(([, d]) => d.contains(e.target))?.[0]; return i === undefined ? null : [i, field.get(i)]; };
  box.addEventListener('click', (e) => {
    const [i, r] = rowOf(e) ?? [];
    if (!r) return;
    if (e.target.closest('.turn') && flags(r.flags).holds) { flip(r, e.shiftKey || e.altKey); return; }
    if (twice(field, e, r.value)) { act(r); return; }
    go(i);
  });
  const act = (r) => { const f = flags(r.flags); if (f.type < 5) app.edit(r.value); else if (f.holds) flip(r); };

  // Keys wait for each other: the next one may mean what the one before has opened.
  let line = Promise.resolve();
  const next = (run) => { line = line.then(run).catch((error) => { if (error.stopped === undefined) console.error(error); }); return line; };
  const KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp', 'ArrowRight', 'ArrowLeft', ' ', 'Enter'];
  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || !KEYS.includes(e.key)) return false;
    next(() => press(e.key, e.shiftKey));
    return true;
  }
  async function press(k, shift) {
    const page = Math.max(1, Math.floor(field.view / field.high) - 1);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: field.total - 1, PageDown: at + page, PageUp: at - page }[k];
    if (to !== undefined || at < 0) { go(at < 0 && k !== 'End' ? Math.max(0, Math.ceil(field.top / field.high)) : to); return; }
    const r = at < 0 ? null : await field.known(at), f = r && flags(r.flags);
    if (!r) return;
    if (k === 'ArrowRight') { if (f.holds && !f.open) await flip(r); else if (f.open) go(at + 1); }
    else if (k === 'ArrowLeft') { if (f.open) await flip(r); else await up(r); }
    else if (k === ' ') { if (f.holds) await flip(r, shift); }
    else act(r);
  }
  async function up(r) {
    const parent = await work('parent', { value: r.value });
    if (parent < 0) return;
    chosen = parent;
    own.pick(parent);
    await turn(4, parent, true);
  }
  box.addEventListener('keydown', (e) => { if (key(e)) { e.preventDefault(); e.stopPropagation(); } });

  const measure = new ResizeObserver(() => { const n = Math.max(2, Math.floor(box.clientWidth * 0.5 / parseFloat(getComputedStyle(box).getPropertyValue('--step')))); if (n !== levels) { levels = n; field.touch(); } });
  measure.observe(box);
  await turn(0);

  return {
    key,
    select(now, show) {
      const value = now?.value ?? -1, same = value === chosen;
      if (own.echo(value)) return;
      chosen = value;
      if (value < 0) { at = -1; going = false; mark(); return; }
      if (!same || (show && show !== true && !field.shows(at))) turn(4, value, true); else mark();
    },
    changed() { return turn(0); },
    signs: () => field.renew(),
    level: (depth) => next(async () => { await turn(3, depth); if (at >= 0) field.show(at); }),
    rect(value) {
      const [i] = [...field.rows].find(([i, r]) => r.content.value === value && field.element(i)) ?? [], shown = field.element(i)?.querySelector('.value');
      if (!shown) return null;
      const r = shown.getBoundingClientRect(), m = stage.parentElement.getBoundingClientRect();
      return { x: r.x - m.x - 8, y: r.y - m.y, w: Math.max(r.width, 120), h: r.height };
    },
    focus: () => box.focus({ preventScroll: true }),
    close() { clearTimeout(again); field.end(); measure.disconnect(); },
  };
}
