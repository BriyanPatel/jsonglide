// Makes types in Node, without a page.
import { join } from 'node:path';
import { read, root, start } from './lib.js';

const { look, write } = await import(join(root, 'web/tools/types/work.js'));
const { Doc } = await import(join(root, 'web/doc.js'));
let engine = null;
export async function shapes(json, { file = 'Root', dictionaries = true, value = 0, fresh = true, turn = async () => {} } = {}) {
  engine ??= await start();
  if (!read(engine, json, fresh).ready) throw new Error(`no JSON: ${String(json).slice(0, 200)}`);
  return look({ doc: new Doc(engine), due: true, turn }, { root: value, file, dictionaries });
}
export async function types(json, language, { title, ...options } = {}) {
  const found = await shapes(json, options);
  return { ...found, ...write(null, { ...found, language, options: { title: title ?? found.title, style: 'interface', pointers: true, enums: true, always: false, ...options } }) };
}
