// The lines of a JSON Lines document that cannot be read, and what is on a line.

// Five numbers for each line, see atlas_lines_wrong in core/lines_calls.blood, and the reasons.
export async function wrong(job) {
  const { engine } = job, total = engine.facts().wrong;
  const rows = new Uint32Array(total * 5), why = {};
  for (let i = 0; i < total;) {
    const at = engine.scratch, n = engine.x.atlas_lines_wrong(engine.h, i, at, Math.min(total - i, 3000) * 5) >>> 0;
    if (!n) break;
    rows.set(new Uint32Array(engine.x.memory.buffer, at, n * 5), i * 5);
    i += n;
    await job.turn(i / total);
  }
  for (let i = 4; i < rows.length; i += 5) why[rows[i]] ??= engine.text((p, n) => engine.x.atlas_lines_why(engine.h, rows[i], p, n));
  return { rows: job.move(rows), why };
}

// The last line is empty when the file ends with a line break.
export async function find(job, { line }) {
  const { engine } = job, { rows, bytes } = engine.facts();
  const number = (row) => engine.rowSpans(row, row + 1);
  const [from, to, last] = number(rows - 1), total = from === to && last > 1 ? last - 1 : last;
  if (line > total) return { total };
  let lo = 0, hi = rows - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (number(mid)[2] < line) lo = mid + 1; else hi = mid; }
  return { total, byte: Math.min(number(lo)[0], bytes), ...engine.line(line) };
}
