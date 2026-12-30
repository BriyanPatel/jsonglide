export function members({ doc }) { return [...doc.members(0)].map((value) => ({ value, name: doc.key(value) ?? doc.path(value), end: doc.next(value) })); }
