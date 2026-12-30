#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { canOpen, openBrowser } from './browser.js';
import { Problem, bytes, fromPath, fromStream, printable, viaCurl } from './input.js';
import { serve } from './server.js';

const HELP = `Opens a JSON file as a map in your browser. The file stays on this computer.

  jsonglide data.json
  ${viaCurl('https://example.com/data.json')}
  jsonglide                 opens JSONGlide without a file

  --port <number>   use this port instead of a free one
  --no-open         only print the address
  --version, -v     print the version
  --help, -h        print this text

Files can be up to 400 MB. Reloading the tab reads the file again.
`;

const say = (text) => process.stdout.write(`${text}\n`);

function readArguments() {
  let read;
  try {
    read = parseArgs({
      allowPositionals: true,
      options: {
        'help': { type: 'boolean', short: 'h' },
        'version': { type: 'boolean', short: 'v' },
        'no-open': { type: 'boolean' },
        'port': { type: 'string' },
      },
    });
  } catch (error) {
    // The first sentence says what is wrong. The rest is advice for programmers.
    throw new Problem(`${printable(error.message.split(/\.\s/)[0])}. See jsonglide --help.`);
  }
  const { values, positionals } = read;
  if (positionals.length > 1) throw new Problem('Give one file at a time. A name with spaces needs quotes around it.');
  const port = values.port ?? '0';
  if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) throw new Problem('--port needs a number from 1 to 65535.');
  return { ...values, port: Number(port), path: positionals[0] };
}

async function takeInput(path) {
  if (path === '') throw new Problem('The name of the file is empty.');
  if (/^https?:\/\//i.test(path)) {
    throw new Problem(`jsonglide does not fetch web addresses. Let curl do it:\n  ${viaCurl(URL.canParse(path) ? new URL(path).href : 'https://…')}`);
  }
  if (path !== undefined) return fromPath(path);
  if (process.stdin.isTTY) return null;
  const patience = setTimeout(() => say('Waiting for the end of the piped data. Press Ctrl+C to stop.'), 1500);
  try { return await fromStream(process.stdin); } finally { clearTimeout(patience); }
}

async function main() {
  if (parseInt(process.versions.node, 10) < 20) throw new Problem(`jsonglide needs Node 20 or newer. This is ${process.versions.node}.`);
  const options = readArguments();
  if (options.help) return void process.stdout.write(HELP);
  if (options.version) return say(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);

  const input = await takeInput(options.path);
  const server = await serve(input, { port: options.port });
  // Ctrl+C is the usual way to finish, so it counts as success.
  process.on('SIGINT', () => { process.stdout.write('\n'); process.exit(0); });
  server.gone.then(() => { say('The page was closed. Run the command again to open it.'); process.exit(0); });

  const what = input ? `${printable(input.name)} (${bytes(input.size)})` : 'JSONGlide';
  const opens = !options['no-open'] && canOpen();
  say(opens ? `${what} opens in your browser.` : `${what} is ready. Open this address in a browser:`);
  say(server.url);
  if (!opens && process.env.SSH_CONNECTION) say(`From another computer, forward the port first: ssh -L ${server.port}:127.0.0.1:${server.port} ...`);
  say(`${input ? 'The file stays' : 'Files you open there stay'} on this computer. Close the tab or press Ctrl+C to stop.`);
  if (opens) openBrowser(server.once(), () => { if (!server.visited) say('The browser could not be opened. Open the address above yourself.'); });
}

// Whoever read our output may have left. The map stays up all the same.
process.stdout.on('error', () => {});
main().catch((error) => {
  const text = error instanceof Problem ? error.message : error.stack.split('\n').map(printable).join('\n');
  process.stderr.write(`${text}\n`, () => process.exit(1));
});
