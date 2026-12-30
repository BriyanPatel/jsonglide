// Counts what each product draws for a text, with each product's own code: cards of JSONGlide from
// build/atlas.wasm, nodes and edges of JSON Crack from its own parser (packages/jsoncrack-react/src).

import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Engine } from '../../web/engine.js';
import { crack, root } from './places.mjs';

// JSON Crack's sources leave out the file ending in their imports.
registerHooks({
  resolve(name, context, next) {
    if (name.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const file = new URL(name + '.ts', context.parentURL);
      if (existsSync(fileURLToPath(file))) return { url: file.href, shortCircuit: true, format: 'module-typescript' };
    }
    return next(name, context);
  },
});
const { parseGraph } = await import(pathToFileURL(`${crack}/packages/jsoncrack-react/src/parser.ts`).href);

export function crackNodes(text) {
  const { nodes, edges, errors } = parseGraph(text);
  return { nodes: nodes.length, edges: edges.length, errors: errors.length };
}

const wasm = readFileSync(`${root}/build/atlas.wasm`);
export async function atlasCards(bytes) {
  const engine = await Engine.start(wasm);
  engine.camera(0, 1440, 850, 2);
  engine.read(bytes, true);
  while (engine.readOn(1 << 28, 0) < 2);
  const f = engine.facts();
  return { cards: f.cards, values: f.values, levels: f.levels, broken: f.broken };
}
