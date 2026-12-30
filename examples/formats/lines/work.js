// Each line is a text in a list. A line with a zero byte cannot be read.
import { several } from '../../bits.js';
import { OBJECT, STRING, unreadable } from '../../doc.js';

const encoder = new TextEncoder();

export async function read(job, { data, options }) {
  const bytes = new Uint8Array(data);
  const quote = await job.blood('quote');
  const out = [];
  let skipped = 0;
  for (let at = 0; at < bytes.length;) {
    if (job.due) await job.turn(at / bytes.length);
    const next = bytes.indexOf(10, at), end = next < 0 ? bytes.length : next;
    const line = bytes.subarray(at, end), zero = line.indexOf(0);
    if (zero >= 0) throw unreadable('A line of text cannot hold a zero', bytes, at + zero);
    if (options.skip && !line.length) skipped++;
    else out.push(quote.text((q, m) => quote.give(line, (p, n) => quote.x.quote_line(p, n, q, m))));
    at = end + 1;
  }
  return { json: job.move(encoder.encode(`[\n  ${out.join(',\n  ')}\n]\n`)), notes: skipped ? [`${several(skipped, 'empty line was', 'empty lines were')} left out.`] : [] };
}

export async function write(job) {
  const { doc } = job;
  const chunks = [];
  let lost = 0;
  for (let i = 0; i < doc.size; i++) {
    if (job.due) await job.turn(i / doc.size);
    if (doc.type(i) < STRING) chunks.push(`${doc.raw(i)}\n`); else if (doc.type(i) === STRING) chunks.push(`${doc.text(i)}\n`); else if (doc.type(i) === OBJECT) lost++;
  }
  return { blob: new Blob(chunks, { type: 'text/plain' }), notes: lost ? [`The keys of ${several(lost, 'object')} are left out.`] : [] };
}
