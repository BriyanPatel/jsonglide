// Makes page/drafts.json: the official schemas that describe schemas, one list for all drafts, without
// spaces, titles, descriptions, comments and defaults. Nothing that decides anything is left out.
//   node third_party/json-schema/cut.mjs FOLDER     where the files of json-schema.org lie
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = process.argv[2], here = dirname(fileURLToPath(import.meta.url));
const NOTES = new Set(['title', 'description', '$comment', 'default', 'deprecated', 'examples']);
// Below these the keys are names and not keywords.
const NAMED = new Set(['properties', 'patternProperties', 'definitions', '$defs', 'dependencies', 'dependentSchemas', '$vocabulary']);
const cut = (v, names) => (Array.isArray(v) ? v.map((w) => cut(w)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => names || !NOTES.has(k)).map(([k, w]) => [k, cut(w, !names && NAMED.has(k))])) : v);
const all = readdirSync(from).filter((f) => f.endsWith('.json')).sort().map((f) => cut(JSON.parse(readFileSync(join(from, f), 'utf8'))));
writeFileSync(join(here, 'page/drafts.json'), JSON.stringify(all));
