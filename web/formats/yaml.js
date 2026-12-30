// A line that YAML can begin with: a key with a colon, an entry of a list, or a comment.
const LINE = /^\s*(- |-$|#|(- )*("[^"]*"|'[^']*'|[\w$./@<][^:#{}[\],"]*):( |$))/;

export const format = {
  id: 'yaml', name: 'YAML', ends: ['yaml', 'yml'], place: 20,
  save: 'YAML',
  // Most lines have to look like it, because a plain text can hold a colon too.
  fits(head, whole) {
    if (/^(%YAML|---\s)/.test(head)) return 0.95;
    const lines = head.split(/\r?\n/).slice(0, whole ? undefined : -1).filter((l) => l.trim()).slice(0, 60);
    if (!lines.length || !LINE.test(lines[0]) || lines.every((l) => /^\s*#/.test(l))) return 0;
    // JSON that lacks its outer brackets.
    if (lines.some((l) => /^\s*"[^"]*":.*,\s*("|$)/.test(l))) return 0;
    return 0.8 * lines.filter((l) => LINE.test(l) || /^\s{2,}\S/.test(l)).length / lines.length;
  },
  options: [{ id: 'merge', label: 'Fill in merge keys (<<)', value: true }],
};
