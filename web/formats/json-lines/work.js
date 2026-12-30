// Writes a document as JSON Lines, or JSON Lines as one JSON list. The core makes a few megabytes at
// a time, and each piece leaves the memory of the worker as a Blob.

async function put(job, what, begin, end) {
  const { engine } = job, { size } = job.doc;
  let blob = new Blob([begin]);
  for (let from = 0; from < size;) {
    const { next, bytes } = engine.items(what, from);
    blob = new Blob([blob, bytes]);
    from = next;
    await job.turn(from / size);
  }
  return new Blob([blob, end], { type: what ? 'application/json' : 'application/jsonl' });
}

export async function write(job) { return { blob: await put(job, 0, '', '') }; }
export async function list(job) { return { blob: await put(job, 1, '[\n', '\n]\n') }; }
