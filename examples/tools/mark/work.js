import { NUMBER, STRING } from '../../doc.js';

export async function mark(job, { letters }) {
  const { doc } = job;
  const groups = { added: [], changed: [], attention: [] };
  const rows = [];
  for (let i = 1; i < doc.size; i++) {
    if (job.due) await job.turn(i / doc.size);
    const type = doc.type(i);
    if (type > STRING) continue;
    const text = doc.raw(i);
    if (letters === 'slow') { while (!job.due); await job.turn(i / doc.size); }
    if (!text.includes(letters)) continue;
    const mark = type === STRING ? 'changed' : type === NUMBER ? 'added' : 'attention';
    groups[mark].push(i);
    if (rows.length < 1000) rows.push({ value: i, mark, path: doc.path(i), text });
  }
  job.mark(groups);
  const counts = Object.fromEntries(Object.entries(groups).filter(([, all]) => all.length).map(([name, all]) => [name, all.length]));
  return { size: rows.length, rows, counts };
}
