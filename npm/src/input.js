// Where the JSON comes from. An input has a name, a size and open(), which gives its bytes as they
// are. Nothing here turns them into text.

import { constants, createReadStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { Readable } from 'node:stream';

export const LARGEST = 400e6; // the same limit as in the app

// Something the person can do something about. Shown without a stack.
export class Problem extends Error {}

export const bytes = (n) => n < 1000 ? `${n} ${n === 1 ? 'byte' : 'bytes'}` : n < 1e6 ? `${(n / 1e3).toFixed(1)} KB` : `${(n / 1e6).toFixed(1)} MB`;

// A file name can hold codes that would steer the terminal or turn the text around.
export const printable = (text) => text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '?');

// How to get a file from the web, in one line or two. PowerShell can change text in a pipe, so on
// Windows curl writes a file. The address comes from URL, so it holds no spaces, line ends or double
// quotes. PowerShell would run $(...) and read ` in it, and other shells would end the text at '.
export function viaCurl(address, platform = process.platform) {
  if (platform === 'win32') return `curl.exe -fsSL -o download.json "${address.replaceAll('$', '%24').replaceAll('`', '%60')}"\n  jsonglide download.json`;
  return `curl -fsSL '${address.replaceAll("'", '%27')}' | jsonglide`;
}

// Opening a named pipe would wait for its other end, and then not even Ctrl+C could end the command.
// So it is opened without waiting (Windows does not have this) and only a real file is accepted.
async function openFile(full) {
  const file = await open(full, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  const info = await file.stat();
  if (info.isFile()) return { file, size: info.size };
  await file.close();
  throw new Error('This is no longer a file.');
}

export async function fromPath(path) {
  const full = resolve(path);
  const shown = printable(path);
  let info;
  try {
    info = await stat(full);
    if (info.isFile()) await (await openFile(full)).file.close();
    // Such as <(curl ...), which can be read only once.
    else if (!info.isDirectory()) return await fromStream(createReadStream(full));
  } catch (error) {
    if (error instanceof Problem) throw error;
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new Problem(`There is no file ${shown}`);
    if (error.code === 'EACCES' || error.code === 'EPERM') throw new Problem(`You do not have permission to read ${shown}`);
    throw new Problem(`${shown} could not be read: ${printable(error.message)}`);
  }
  if (info.isDirectory()) throw new Problem(`${shown} is a folder. Give the name of one JSON file.`);
  if (!info.size) throw new Problem(`${shown} is empty.`);
  if (info.size > LARGEST) throw new Problem(`${shown} is ${bytes(info.size)}. JSONGlide opens files up to 400 MB.`);
  return {
    name: basename(full),
    size: info.size,
    // Opened anew each time, so a reload shows what is in the file now.
    async open() {
      const { file, size } = await openFile(full);
      return { size, stream: file.createReadStream({ end: Math.max(0, size - 1) }) };
    },
  };
}

// Kept in memory, because a reload needs it again and a pipe gives it once.
export async function fromStream(stream) {
  const parts = [];
  let size = 0;
  for await (const part of stream) {
    size += part.length;
    if (size > LARGEST) throw new Problem(`The piped data is larger than 400 MB, the most JSONGlide opens.`);
    parts.push(part);
  }
  if (!size) throw new Problem('The piped data is empty. There is nothing to open.');
  return { name: 'piped.json', size, open: async () => ({ size, stream: Readable.from(parts) }) };
}
