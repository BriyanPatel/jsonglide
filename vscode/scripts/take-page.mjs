// Takes over a finished page of JSONGlide, byte for byte, and notes its SHA-256.
//   node scripts/take-page.mjs [path to dist/index.html]     take it, together with its notices
//   node scripts/take-page.mjs --check                       is app/index.html still what was taken?
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const from = process.argv[2] ?? '../main/dist/index.html', here = resolve(process.cwd(), from);
process.chdir(new URL('..', import.meta.url).pathname);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const stop = (text) => { console.error(text); process.exit(1); };

if (from === '--check') {
  const noted = JSON.parse(readFileSync('app/taken.json', 'utf8'));
  if (sha256(readFileSync('app/index.html')) !== noted.sha256) stop('app/index.html is not the page that was taken over');
  console.log(`app/index.html is ${noted.sha256}`);
  process.exit();
}
const page = readFileSync(here), text = page.toString();
if (!text.includes('<title>JSONGlide</title>')) stop(`${from} is not the page of JSONGlide`);
if (!/host: ?connect/.test(text)) stop('This page has no handle for programs around it');
// page/start.js takes hold of these. The tests see the rest.
const missing = ['toggle-source', 'notice-go', 'refused-go', 'source-fault', 'inline', 'inline-text', 'file', 'map', 'keys', 'name', 'refused-as'].filter((id) => !text.includes(`id="${id}"`));
if (missing.length) stop(`The page has changed. page/start.js uses ${missing.join(', ')}, which it does not have any more.`);
mkdirSync('app', { recursive: true });
writeFileSync('app/index.html', page);
writeFileSync('app/taken.json', `${JSON.stringify({ sha256: sha256(page), bytes: page.length }, null, 2)}\n`);
// The licences of what is in the page come from the same place.
const project = join(dirname(here), '..');
for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) if (existsSync(join(project, file))) copyFileSync(join(project, file), file);
console.log(`Took ${sha256(page)}, ${(page.length / 1000).toFixed(0)} KB. Now run the tests: npm test`);
