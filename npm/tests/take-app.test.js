import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const here = join(import.meta.dirname, '..');
const read = (...path) => readFile(join(...path), 'utf8');
let project, copy;
before(async () => {
  project = await mkdtemp(join(tmpdir(), 'jsonglide-'));
  copy = join(project, 'npm');
  await mkdir(join(project, 'dist'));
  for (const part of ['package.json', 'scripts', 'app']) await cp(join(here, part), join(copy, part), { recursive: true });
  await writeFile(join(project, 'LICENSE'), 'the licence');
  await writeFile(join(project, 'THIRD-PARTY-NOTICES.md'), 'tests <!-- in the page -->\nfonts\n<!-- end of the page part --> more');
});
after(() => rm(project, { recursive: true, force: true }));

test('takes over the newest app with its licence and notices, or nothing', async () => {
  const take = () => spawnSync(process.execPath, [join(copy, 'scripts/take-app.js')], { encoding: 'utf8' });
  const app = `${await read(here, 'app/index.html')}<!-- newer -->`;
  await writeFile(join(project, 'dist/index.html'), app);
  assert.equal(take().status, 0);
  assert.equal(await read(copy, 'app/index.html'), app);
  assert.match(await read(copy, 'app/index.html.sha256'), new RegExp(`^${createHash('sha256').update(app).digest('hex')} `));
  assert.equal(await read(copy, 'LICENSE'), 'the licence');
  assert.match(await read(copy, 'THIRD-PARTY-NOTICES.md'), /\n\nfonts\n$/);

  await writeFile(join(project, 'dist/index.html'), app.replaceAll('await file.arrayBuffer()', ''));
  const failed = take();
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /no longer contains await file\.arrayBuffer/);
  assert.equal(await read(copy, 'app/index.html'), app);
});

// Only where this folder lies in the project, which has the built app next to it.
const built = join(here, '../dist/index.html');
test('the app is the one that was built last', { skip: !existsSync(built) && 'no built app in the folder above' }, async () => {
  assert.ok((await readFile(built)).equals(await readFile(join(here, 'app/index.html'))), 'Run npm run take-app');
});
