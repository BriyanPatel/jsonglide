// Builds two more pages for ui/foundation.spec.js: with the tools, formats and views of examples/ in
// place of the real ones, and with none at all.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../..');
export default function setup() {
  const run = (...what) => execFileSync(what[0], what.slice(1), { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  run('sh', 'scripts/core.sh', 'examples');
  run('node', 'scripts/build.mjs', '--from', 'examples', '--out', 'build/examples.html');
  run('node', 'scripts/build.mjs', '--from', 'examples/parts', '--out', 'build/bare.html');
}
