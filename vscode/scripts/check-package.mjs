// Looks into a finished package: only what belongs there, the page that was tested, every licence,
// and nothing that tells about the computer it was made on.
//   node scripts/check-package.mjs build/jsonglide-0.1.0.vsix
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';

const file = process.argv[2], stop = (text) => { console.error(text); process.exit(1); };
const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n').sort();
const wanted = ['[Content_Types].xml', 'extension.vsixmanifest', ...['LICENSE.txt', 'THIRD-PARTY-NOTICES.md', 'app/index.html', 'app/taken.json', 'changelog.md', 'dist/node.js', 'dist/page.css', 'dist/page.js', 'dist/web.js', 'docs/map-dark.png', 'docs/map-light.png', 'docs/selection.png', 'icons/icon.png', 'icons/map-dark.svg', 'icons/map-light.svg', 'icons/mark.svg', 'package.json', 'readme.md'].map((n) => `extension/${n}`)].sort();
if (names.join('\n') !== wanted.join('\n')) stop(`Not the files that were expected:\n${names.join('\n')}`);
const read = (name) => execFileSync('unzip', ['-p', file, name.replace('[', '\\[')], { maxBuffer: 1e8 });
const page = read('extension/app/index.html');
if (!page.equals(readFileSync(new URL('../app/index.html', import.meta.url)))) stop('The page is not the one in app/');
// What the page names at its end has to be in the notices as well.
const notices = read('extension/THIRD-PARTY-NOTICES.md').toString();
const named = page.toString().match(/id="licences">([\s\S]*?)<\/script>/)?.[1] ?? '';
for (const line of named.match(/^### .*/gm) ?? stop('The page has no licences')) if (!notices.includes(line)) stop(`The notices lack ${line}`);
const personal = [homedir(), /\/(Users|home)\/[a-z]/, new RegExp(`\\b${userInfo().username}\\b`), /[\w.]+@[\w-]+\.(com|net|io|invalid)\b/];
for (const name of names) {
  if (name.endsWith('.png')) continue;
  const text = read(name).toString();
  for (const p of personal) {
    const at = typeof p === 'string' ? text.indexOf(p) : text.search(p);
    if (at >= 0) console.log(`Look at ${name}: ${JSON.stringify(text.slice(Math.max(0, at - 40), at + 60))}`);
  }
}
console.log(`${file}: ${names.length} files, ${(readFileSync(file).length / 1000).toFixed(0)} KB`);
