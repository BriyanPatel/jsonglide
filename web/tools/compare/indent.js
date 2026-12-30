// A list or an object in lines of its own, however it is written, also when its end is cut off. The
// texts and numbers in it stay as they are.
export function indent(raw) {
  let out = '', deep = 0;
  for (const [t] of raw.matchAll(/"(?:[^"\\]|\\.)*"?|[{}[\],:]|[^\s"{}[\],:]+/gs)) {
    if (t === '{' || t === '[') out += t + '\n' + '  '.repeat(++deep);
    else if (t === '}' || t === ']') { deep = Math.max(0, deep - 1); out = /[[{]\s*$/.test(out) ? out.trimEnd() + t : `${out}\n${'  '.repeat(deep)}${t}`; }
    else out += t === ',' ? `,\n${'  '.repeat(deep)}` : t === ':' ? ': ' : t;
  }
  return out;
}
