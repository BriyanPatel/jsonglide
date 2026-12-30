// Shared by the tests: starts the command and waits for what it prints.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// JSONGLIDE_BIN lets the same tests run against an installed package.
const bin = process.env.JSONGLIDE_BIN ?? fileURLToPath(new URL('../src/cli.js', import.meta.url));

export function start(args, { env, input } = {}) {
  const child = spawn(process.execPath, [bin, ...args], { env: { ...process.env, SSH_CONNECTION: '', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const run = { child, out: '', err: '' };
  let look = () => {};
  child.stdout.on('data', (d) => { run.out += d; look(); });
  child.stderr.on('data', (d) => { run.err += d; });
  run.done = new Promise((go) => child.on('close', (code, signal) => go({ code, signal })));
  run.said = (what) => new Promise((go, no) => {
    look = () => { const m = run.out.match(what); if (m) go(m); };
    look();
    run.done.then(() => no(new Error(`The command ended: ${run.out}${run.err}`)));
  });
  run.url = () => run.said(/http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{48}\//).then(([url]) => url);
  child.stdin.on('error', () => {}); // it may end before it has read everything
  if (input !== undefined) child.stdin.end(input);
  return run;
}
