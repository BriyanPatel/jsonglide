import { open } from 'node:fs/promises';

// Files on the disk are read piece by piece, so a large one is never whole in the process that all
// extensions share.
export async function disk(path) {
  const file = await open(path, 'r');
  return {
    async read(from, to) {
      const bytes = new Uint8Array(to - from);
      const { bytesRead } = await file.read(bytes, 0, bytes.length, from);
      return bytesRead === bytes.length ? bytes : bytes.slice(0, bytesRead);
    },
    close: () => file.close(),
  };
}
