// The worker's side: reads the document, and writes what was found in a language.

import { look as read } from './shapes.js';
import { write as put } from './write.js';
import { singular, words } from './names.js';

// `file` is the name of the document. A value is called by its key, or by that of the list it is in.
export async function look(job, { root, file, dictionaries }) {
  const { doc } = job, lines = doc.lines && root === 0;
  let at = root, called = file;
  while (at > 0 && !doc.hasKey(at)) at = doc.parent(at);
  if (doc.hasKey(at)) called = doc.key(at);
  const name = words(called);
  return { ...await read(job, root, { dictionaries, lines }), title: (at !== root || lines ? singular(name) : name).join(' ') };
}
export const write = (job, { model, facts, language, options }) => put(model, facts, language, options);
