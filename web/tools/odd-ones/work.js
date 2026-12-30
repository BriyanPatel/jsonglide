import { LIST } from '../../doc.js';
import { Gather, LEAST } from './gather.js';
import { Rules } from './rules.js';

const FINDINGS = 200, SHOWN = 3;

// Looks through the whole document. Answers the findings, most useful first.
export async function check(job) {
  const gather = new Gather(job);
  await gather.structure();
  await gather.values();
  const rules = new Rules(gather), all = await rules.all(job);
  let groups = 0, objects = 0;
  gather.objects.forEach((g, p) => { if (g && g.any < 0 && g.n >= LEAST) { groups++; objects += g.n; } });
  const shown = all.slice(0, FINDINGS).map((f) => ({ line: f.line, note: f.note, values: job.move(Uint32Array.from(f.values)), examples: f.values.slice(0, SHOWN).map((v) => row(job.doc, v)) }));
  return { found: shown, total: all.length, values: job.doc.size, groups, objects };
}

// Lines for a list of values.
export async function rows(job, { values }) {
  const out = [];
  for (const v of values) { if (job.due) await job.turn(out.length / values.length); out.push(row(job.doc, v)); }
  return out;
}

const row = (doc, v) => ({ value: v, path: doc.path(v), text: glance(doc, v) });
function glance(doc, v) {
  const a = doc.number(3, v), b = doc.number(4, v);
  const text = new TextDecoder().decode(doc.bytes(a, Math.min(b, a + 200))).replace(/\s+/g, ' ');
  return text.length > 90 || b - a > 200 ? `${text.slice(0, 89)}…` : text;
}

// Marks what is told, on the map.
export async function mark(job, { values }) { job.mark({ attention: values }); }
