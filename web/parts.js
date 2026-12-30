// Parts: pieces of code and data that lie packed in the page until somebody needs them. The build
// makes them from the folders of tools, formats and views, from parts/ and from third_party/.
// `fetch` answers the packed bytes of a part. The page has them; the worker asks the page.

export function unpack64(text) {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export class Parts {
  constructor(fetch) { this.fetch = fetch; this.known = new Map(); }

  async bytes(name) {
    const packed = await this.fetch(name);
    if (!packed) throw new Error(`This copy of the page lacks ${name}`);
    // Not from a Blob: in a page on disk the worker of Safari cannot read its own.
    const stream = new ReadableStream({ start(to) { to.enqueue(packed); to.close(); } });
    return new Uint8Array(await new Response(stream.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }

  // Runs once and then stays.
  once(name, make) {
    if (!this.known.has(name)) this.known.set(name, make().catch((error) => { this.known.delete(name); throw error; }));
    return this.known.get(name);
  }
  // A module of this project. What it shares with the page or the worker is not in it twice.
  code(name) { return this.once(name, async () => { await this.run(name); const { part, shared } = globalThis.ATLAS; globalThis.ATLAS.part = null; return part(shared); }); }
  // A script by others, as it is. `called` is the global name it leaves behind.
  script(name, called) { return this.once(name, async () => { await this.run(name); return globalThis[called]; }); }

  async address(name) { return URL.createObjectURL(new Blob([await this.bytes(name)], { type: 'text/javascript' })); }
  async run(name) {
    const src = await this.address(name);
    if (globalThis.importScripts) importScripts(src);
    else await new Promise((go, fail) => document.head.append(Object.assign(document.createElement('script'), { src, onload: go, onerror: () => fail(new Error(`${name} did not start`)) })));
    URL.revokeObjectURL(src);
  }
}

// The page holds each part in an element that no browser runs, after everything else.
export async function lying(name) {
  const find = () => document.querySelector(`script[data-part="${CSS.escape(name)}"]`);
  if (!find() && document.readyState === 'loading') await new Promise((go) => addEventListener('DOMContentLoaded', go, { once: true }));
  const found = find();
  return found && unpack64(found.textContent);
}
