// Takes over the built app, its notices and the licence from the project, and notes the hash of the app.
//   npm run take-app              from the folder above this one
//   npm run take-app -- <folder>  from another copy of the project

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const here = join(import.meta.dirname, '..');
const project = process.argv[2] ? resolve(process.argv[2]) : join(here, '..');

const app = await readFile(join(project, 'dist/index.html'));
// What src/page.html and src/input.js count on. If one is missing, look at both before going on.
for (const need of ['id="file"', 'id="empty"', 'id="said"', 'name="theme-color"', 'dataset.ready', 'LARGEST = 400e6', 'file.size > LARGEST', 'await file.arrayBuffer()']) {
  if (!app.includes(need)) throw new Error(`The app no longer contains ${need}. Nothing was taken over.`);
}

const licence = await readFile(join(project, 'LICENSE'));
const [, inPage] = (await readFile(join(project, 'THIRD-PARTY-NOTICES.md'), 'utf8')).split('<!-- in the page -->');
const [notices, end] = inPage?.split('<!-- end of the page part -->') ?? [];
if (end === undefined) throw new Error('THIRD-PARTY-NOTICES.md has no marked part about the page. Nothing was taken over.');

const sum = createHash('sha256').update(app).digest('hex');
await writeFile(join(here, 'app/index.html'), app);
await writeFile(join(here, 'app/index.html.sha256'), `${sum}  index.html\n`);
await writeFile(join(here, 'LICENSE'), licence);
await writeFile(join(here, 'THIRD-PARTY-NOTICES.md'), `# Third-party notices

The command itself uses only Node. The page in \`app/index.html\` contains work by others. Their notices follow. File names in them are those of the project at https://github.com/BriyanPatel/jsonglide.

${notices.trim()}
`);
console.log(`Took over ${app.length} bytes, SHA-256 ${sum}`);
