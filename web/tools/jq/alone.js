// jq in a worker of its own, which stays while the tool is open. A filter cannot be told to stop, so
// the page ends this worker when one takes too long, and starts another.

import { ending, Jq } from './jq.js';

const TROUBLES = 20;             // errors told; the rest is counted
const PATIENCE = 1500;           // milliseconds that results are counted after there is enough text

let jq = null;

export function start({ wasm, most }) { jq = new Jq(wasm, most); }

// Takes a piece of the document. With the last one it answers what jq cannot keep.
export function feed({ text, last }) {
  return guarded(() => {
    let why = '';
    jq.says = (_, __, text) => { why = text; };
    if (!jq.feed(text, last)) throw new Error(`jq could not read this: ${why}`);
    return last ? jq.facts() : null;
  });
}

// Runs a filter and answers up to `most` bytes of the result. `whole` says to go on to the end
// then; otherwise results are only counted, and after a while no more.
export function run({ filter, how, most, whole }, move) {
  const parts = [], troubles = [], notes = [];
  let size = 0, results = 0, more = 0, cut = false, ended = true, until = 0;
  const good = guarded(() => jq.run(filter, how, {
    wrote(bytes) {
      const fits = bytes.subarray(0, most - size);
      if (fits.length < bytes.length) cut = true;
      if (fits.length) { parts.push(fits.slice()); size += fits.length; }
    },
    says(kind, input, text) {
      if (kind === 'message') { if (notes.length < TROUBLES) notes.push(text); } else if (troubles.length < TROUBLES) troubles.push({ kind, input, text }); else more++;
    },
    wants() {
      results++;
      if (size < most && !cut) return 1;
      cut = true;
      if (whole) { ended = false; results--; return 0; }
      const now = performance.now();
      until ||= now + PATIENCE;
      if (now < until) return 2;
      ended = false;
      return 0;
    },
  }));
  const text = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { text.set(p, at); at += p.length; }
  move.push(text.buffer);
  return { good, text, cut, results, ended, troubles, more, notes };
}

function guarded(run) {
  try { return run(); } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError || error instanceof RangeError)) throw error;
    const { last } = jq;
    jq = null;
    throw Object.assign(new Error(ending(error, last)), { fault: { over: true } });
  }
}
