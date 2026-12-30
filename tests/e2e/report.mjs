// Turns the results of run.sh into docs/test-report.md. Exits with 1 when anything failed.
// Tests that say themselves why they cannot run here are listed, and are no failure.
// `node report.mjs browsers` only checks that the three browsers are there.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { join } from 'node:path';
import { chromium, firefox, webkit } from '@playwright/test';

const root = join(import.meta.dirname, '../..');
const out = process.argv[2];

if (out === 'browsers') {
  const missing = [chromium, firefox, webkit].filter((b) => !existsSync(b.executablePath())).map((b) => b.name());
  if (missing.length) {
    console.error(`Missing browsers: ${missing.join(', ')}. This puts them into Playwright's cache folder:\n  cd tests/e2e && npx playwright install ${missing.join(' ')}`);
    process.exit(1);
  }
  process.exit(0);
}

const read = (name) => (existsSync(join(out, name)) ? readFileSync(join(out, name), 'utf8') : null);
const ended = (name) => read(`${name}.code`)?.trim() ?? 'did not run';
const plain = (text) => text.replace(/\x1b\[[0-9;]*m/g, '').replaceAll(root, '.').replaceAll(os.homedir(), '~');
const lines = [];
const say = (...l) => lines.push(...l);
const bad = [];

const rows = [];
const counts = {};
const report = JSON.parse(read('playwright.json') ?? 'null');
const walk = (suite, above) => {
  const title = suite.title === suite.file ? above : [...above, suite.title];
  for (const s of suite.suites ?? []) walk(s, title);
  for (const spec of suite.specs ?? []) for (const t of spec.tests) {
    const last = t.results.at(-1);
    const result = t.status === 'expected' ? 'passed' : t.status === 'skipped' ? 'skipped' : 'failed';
    const c = (counts[t.projectName] ??= { passed: 0, failed: 0, skipped: 0 });
    c[result]++;
    const name = [...title, spec.title].filter(Boolean).join(': ');
    rows.push({ project: t.projectName, file: spec.file, name: name.replace(/ ?@everywhere/, ''), result, ms: last?.duration ?? 0, why: t.annotations?.find((a) => a.type === 'skip')?.description, error: (last?.errors ?? []).map((e) => plain(e.message ?? '')).join('\n') });
  }
};
for (const s of report?.suites ?? []) walk(s, []);
for (const e of report?.errors ?? []) bad.push(`Playwright: ${plain(e.message)}`);
const total = { passed: 0, failed: 0, skipped: 0 };
for (const c of Object.values(counts)) for (const k in total) total[k] += c[k];

const blood = read('blood.txt')?.match(/picked=(\d+) executed=\d+ passed=(\d+) failed=(\d+) skipped=(\d+) refused=(\d+)/);
const lint = read('blood.txt')?.match(/(\d+) lint findings/)?.[1];
const compare = read('compare.txt')?.trim().split('\n').at(-1);
for (const s of ['build', 'sizes', 'blood', 'compare', 'playwright']) if (ended(s) !== '0') bad.push(`Step "${s}": exit code ${ended(s)}`);
if (!rows.length) bad.push('No result from Playwright.');

const page = join(root, 'dist/index.html');
const built = existsSync(page) ? `${statSync(page).size.toLocaleString('en')} bytes, SHA-256 \`${createHash('sha256').update(readFileSync(page)).digest('hex')}\`` : 'not built';
const versions = report?.config?.version;
const system = process.platform === 'darwin' ? `${execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string']).toString().trim()}, macOS ${execFileSync('sw_vers', ['-productVersion']).toString().trim()}` : `${os.type()} ${os.release()}`;
const failed = rows.filter((r) => r.result === 'failed'), skipped = rows.filter((r) => r.result === 'skipped');

say('# Test report', '',
  'Written by `sh tests/e2e/run.sh`. Do not edit it by hand: the numbers come from the run, the text further down from `tests/e2e/notes.md` and `tests/e2e/notes/`.', '',
  `- Date: ${new Date().toLocaleDateString('sv')}`,
  `- Machine: ${system}, Node ${process.version}, Playwright ${versions ?? 'unknown'}`,
  `- Page tested: \`dist/index.html\`, ${built}`,
  `- Result: **${bad.length || failed.length ? 'something failed' : skipped.length ? `nothing failed, ${skipped.length} tests did not run` : 'everything passed'}**`, '',
  '## This run', '',
  '| Part | Passed | Failed | Skipped |', '|---|---|---|---|');
if (blood) say(`| Unit tests in Blood (type check ${ended('blood') === '0' ? 'ok' : 'or tests failed'}, ${lint ?? '?'} lint findings) | ${blood[2]} | ${+blood[3] + +blood[5]} | ${blood[4]} |`);
const names = { core: 'The core as WebAssembly in Node, against `JSON.parse`', chromium: 'The page in Chromium, all tests', firefox: 'The page in Firefox, main paths of every part', webkit: 'The page in WebKit (the engine of Safari), main paths of every part and small screens' };
for (const [k, c] of Object.entries(counts)) say(`| ${names[k] ?? k} | ${c.passed} | ${c.failed} | ${c.skipped} |`);
say(`| **All Playwright tests** | **${total.passed}** | **${total.failed}** | **${total.skipped}** |`, '',
  `Random comparison by \`scripts/compare.mjs\`: ${compare ?? 'did not run'}.`, '',
  '## Failures of this run', '');
if (!bad.length && !failed.length) say('None. No test is retried, so a test that fails once shows up here.');
for (const b of bad) say(`- ${b}`);
for (const f of failed) say('', `### ${f.name} (${f.file}, ${f.project}, ${f.result})`, '', '`````', f.error.slice(0, 1500) || 'no message', '`````');
if (skipped.length) say('', '## Tests that did not run', '', ...skipped.map((r) => `- ${r.name} (${r.file}, ${r.project})${r.why ? `: ${r.why}` : ''}`));
if (read('sizes.txt')) say('', '## Size of the page', '', '```', read('sizes.txt').trimEnd(), '```');
// Each part of the page may add notes of its own, notes/<name>.md, so nobody edits one shared text.
const folder = join(import.meta.dirname, 'notes'), more = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.md')).sort() : [];
for (const f of ['notes.md', ...more.map((f) => `notes/${f}`)]) say('', readFileSync(join(import.meta.dirname, f), 'utf8').trim());
say('', '## Every test');
const files = new Map();
for (const r of rows) { const tests = files.get(r.file) ?? files.set(r.file, new Map()).get(r.file); tests.set(r.name, [...(tests.get(r.name) ?? []), r]); }
for (const [file, tests] of [...files].sort()) {
  say('', `### ${file}`, '', '| Test | Where | Result | Time |', '|---|---|---|---|');
  for (const [name, all] of tests) say(`| ${name.replaceAll('|', '\\|').replace(/[\n\r]/g, ' ')} | ${all.map((r) => r.project).join(', ')} | ${all.every((r) => r.result === 'passed') ? 'passed' : all.map((r) => `${r.project}: ${r.result}`).join(', ')} | ${all.map((r) => (r.ms / 1000).toFixed(1)).join(' / ')} s |`);
}
writeFileSync(join(root, 'docs/test-report.md'), `${lines.join('\n')}\n`);

console.log(`\nBlood ${blood ? `${blood[2]} of ${blood[1]}` : 'did not run'}. Playwright: ${total.passed} passed, ${total.failed} failed, ${total.skipped} skipped. See docs/test-report.md.`);
process.exit(bad.length || failed.length ? 1 : 0);
