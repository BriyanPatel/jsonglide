// Makes the page for a webview out of the finished page, which stays as it is on the disk. It gets the
// script and style of page/, a stricter policy than its own, and a nonce that only lets run what
// was in this file. Two policies in one page both count.

export function wrap(html, { nonce, script, style }) {
  const policy = `default-src 'none'; script-src 'nonce-${nonce}' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'`;
  const at = html.indexOf('<meta charset="utf-8">');
  if (at < 0) throw new Error('This is not the page of JSONGlide');
  const run = (code) => `<script nonce="${nonce}">${code}</script>\n`;
  let out = `${html.slice(0, at)}<meta http-equiv="Content-Security-Policy" content="${policy}">\n`;
  let from = at, first = true, last = 0;
  // What stands inside a script is never looked at, so nothing in it can be taken for a tag.
  for (let open; (open = html.indexOf('<script', from)) >= 0;) {
    const inside = html.indexOf('>', open) + 1, close = html.indexOf('</script>', inside);
    if (!inside || close < 0) throw new Error('A script of the page has no end');
    out += html.slice(from, open);
    if (html.slice(open, inside) === '<script>') {
      if (first) out += run(script);
      first = false;
      out += `<script nonce="${nonce}">`;
    } else out += html.slice(open, inside);
    from = close;
    out += html.slice(inside, from);
    last = out.length;
  }
  if (first) throw new Error('The page has no script');
  out += html.slice(from);
  const end = last + '</script>'.length;
  out = `${out.slice(0, end)}\n${run('jsonglideStart();')}${out.slice(end)}`;
  return out.replace('</head>', () => `<style>\n${style}</style>\n</head>`);
}
