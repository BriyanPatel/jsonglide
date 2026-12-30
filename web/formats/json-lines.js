// JSON Lines: one JSON value on each line. The core reads the lines itself and leaves the text as it
// is, so `native` tells the page to hand the file over unchanged. See core/lines.blood.

const holds = (line) => { try { return typeof JSON.parse(line) === 'object'; } catch { return false; } };

export const format = {
  id: 'json-lines', name: 'JSON Lines', ends: ['jsonl', 'ndjson', 'log'], save: 'JSON Lines', native: true, place: 10,
  // Most of the first lines are an object or a list, each on its own. The last one may be cut off.
  fits(head, whole) {
    const lines = head.split('\n').slice(0, whole ? undefined : -1).filter((l) => l.trim());
    const good = lines.filter(holds).length;
    return good >= 2 && good * 2 >= lines.length ? 1 : 0;
  },
};
