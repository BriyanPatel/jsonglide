// Makes dist/: the extension for the desktop and for the web, and what goes into the page.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

process.chdir(new URL('..', import.meta.url).pathname);
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
const all = { bundle: true, logLevel: 'warning', legalComments: 'none', charset: 'utf8' };
await build({ ...all, entryPoints: ['src/node.js'], outfile: 'dist/node.js', format: 'cjs', platform: 'node', target: 'node20', external: ['vscode'] });
await build({ ...all, entryPoints: ['src/web.js'], outfile: 'dist/web.js', format: 'cjs', platform: 'browser', target: 'es2022', external: ['vscode'] });
await build({ ...all, entryPoints: ['page/start.js'], outfile: 'dist/page.js', format: 'iife', platform: 'browser', target: 'es2022' });
copyFileSync('page/start.css', 'dist/page.css');
