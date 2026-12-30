// Large data goes from one side to the other in pieces, and the next piece only leaves when the
// last one has arrived. So no message is large and nothing piles up. Both sides use this.

export const PIECE = 4 * 1024 * 1024;

export class Pieces {
  constructor(post) { this.post = post; this.going = new Map(); this.coming = new Map(); this.next = 0; }

  // Sends `size` bytes that `read(from, to)` answers. `about` tells the other side what they are.
  // Resolves when all have arrived, and to false when the other side wants no more.
  async send(about, size, read) {
    const id = ++this.next;
    for (let at = 0; at < size || at === 0;) {
      const bytes = await read(at, Math.min(size, at + PIECE));
      if (size && !bytes.length) throw new Error('The file got shorter while it was read. Try again.');
      const taken = new Promise((go) => { this.going.set(id, go); });
      // A view would drag everything along that lies in the same buffer.
      this.post({ t: 'piece', id, about, size, at, bytes: bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice() });
      at += bytes.length;
      if (!await taken) return false;
      if (at >= size) return true;
    }
  }

  // Takes in a message. Answers { about, bytes } with the last piece.
  take(m) {
    if (m.t === 'more') { this.going.get(m.id)?.(m.on); this.going.delete(m.id); return null; }
    let whole = this.coming.get(m.id);
    if (!whole) this.coming.set(m.id, whole = new Uint8Array(m.size));
    whole.set(m.bytes, m.at);
    this.post({ t: 'more', id: m.id, on: true });
    if (m.at + m.bytes.length < m.size) return null;
    this.coming.delete(m.id);
    return { about: m.about, bytes: whole };
  }

  // The other side is gone.
  end() { for (const go of this.going.values()) go(false); this.going.clear(); this.coming.clear(); }
}
