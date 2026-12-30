// The members of the root, one below the other.
import { el } from '../../bits.js';

export async function open(stage, app) {
  const rows = new Map();
  async function draw() {
    const all = await app.work.start('views/outline/work.js', 'members');
    rows.clear();
    stage.replaceChildren(...all.map(({ value, name, end }) => { const b = el('button', { className: 'text', textContent: name, onclick: () => app.show(value) }); rows.set(b, [value, end]); return el('div', {}, b); }));
    select(app.selection());
  }
  function select(now) { for (const [b, [from, end]] of rows) b.setAttribute('aria-current', String(now !== null && now.value >= from && now.value < end)); }
  await draw();
  return { select, changed: draw, focus: () => rows.keys().next().value?.focus() };
}
