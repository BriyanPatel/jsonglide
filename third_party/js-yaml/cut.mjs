// Makes parser.js: the parser of js-yaml 5.6.2 without its loader, writer and error pictures.
// The parts are cut out, not changed. Get the package with `npm pack js-yaml@5.6.2` and unpack it.
//   node third_party/js-yaml/cut.mjs <folder with package.json>

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [from] = process.argv.slice(2);
const { version } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
if (version !== '5.6.2') throw new Error(`Expected js-yaml 5.6.2, not ${version}`);
const whole = readFileSync(join(from, 'dist/js-yaml.mjs'), 'utf8');
const part = (name) => {
  const at = whole.indexOf(`//#region src/${name}\n`);
  if (at < 0) throw new Error(`${name} is not in it`);
  return whole.slice(at, whole.indexOf('//#endregion\n', at) + 13);
};
writeFileSync(join(import.meta.dirname, 'parser.js'), `// js-yaml 5.6.2, https://github.com/nodeca/js-yaml, MIT License, see LICENSE.
// Only its parser, cut out by cut.mjs and not changed. Do not edit.
// The next line is ours. It stands for the errors of js-yaml, which hold a copy of the whole text.
var YAMLException = { throwAt(source, position, message) { throw Object.assign(new Error(message), { at: position }); } };
${['parser/events.ts', 'parser/parser_scalar.ts', 'common/tagname.ts', 'parser/parser.ts'].map(part).join('')}
export { EVENT_ID, SCALAR_STYLE, getScalarValue, parseEvents, tagNameFull };
`);
