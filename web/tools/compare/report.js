// The differences as a page to keep or to send: one file, no script, nothing from elsewhere.

import { bytes, count, several, signs } from '../../bits.js';
import { LIST } from '../../doc.js';
import { indent } from './indent.js';

const safe = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const style = `:root{color-scheme:light dark;--g:#f8fbfb;--i:#142a33;--q:#4b6570;--l:#cfdcdf;--added:#14804a;--removed:#b8321a;--changed:#6b46c8}
@media(prefers-color-scheme:dark){:root{--g:#111e24;--i:#e4eff2;--q:#a8bec6;--l:#2a404a;--added:#5fd596;--removed:#ff8e76;--changed:#b9a3ff}}
body{margin:0 auto;padding:40px 24px;max-width:1080px;background:var(--g);color:var(--i);font:15px/1.5 system-ui,sans-serif}h1{margin:0 0 20px;font-size:26px}p{margin:4px 0;color:var(--q)}p b{color:var(--i)}
ul{display:flex;flex-wrap:wrap;gap:8px 28px;margin:24px 0;padding:0;list-style:none;font-size:17px}table{width:100%;border-collapse:collapse;table-layout:fixed}th{text-align:left;color:var(--q);font-weight:500}
th,td{padding:10px 12px 10px 0;border-bottom:1px solid var(--l);vertical-align:top}th:first-child{width:104px}td{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere;white-space:pre-wrap}td:first-child{font:inherit;white-space:nowrap}
.added{color:var(--added)}.removed{color:var(--removed)}.changed{color:var(--changed)}i{color:var(--q);font-family:system-ui}@media(max-width:640px){table,tbody,tr,td{display:block}thead{display:none}tr{padding:12px 0;border-bottom:1px solid var(--l)}td{border:0;padding:2px 0}td:empty{display:none}td[data-of]::before{content:attr(data-of) " ";color:var(--q);font-family:system-ui}}`;

export function report({ some, facts, old, fresh, formats, notes }) {
  const signed = { added: '+', removed: '−', changed: '•' };
  const side = (s, of) => `<td data-of="${of}">${s === null ? '<i>not there</i>' : `${s.cut ? '<i>…</i>' : ''}${safe(s.type >= LIST ? indent(s.raw) : s.raw)}${s.more ? '<i> … cut</i>' : ''}`}</td>`;
  const size = (n, format) => `${format ? `${safe(format)}, ` : ''}${bytes(n)}${format ? ' as JSON' : ''}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${safe(old)} and ${safe(fresh)}</title><style>${style}</style></head><body>
<h1>What changed</h1>
<p>Old: <b>${safe(old)}</b>, ${size(facts.oldBytes, formats[0])}, ${several(facts.oldValues, 'value')}</p>
<p>New: <b>${safe(fresh)}</b>, ${size(facts.newBytes, formats[1])}, ${several(facts.newValues, 'value')}</p>
<ul>${Object.entries(signed).map(([k, s]) => `<li class="${k}">${s} ${count(facts[k])} ${signs[k].toLowerCase()}</li>`).join('')}</ul>
${notes.map((t) => `<p>${safe(t)}</p>`).join('\n')}
${some.length < facts.size ? `<p>The first ${count(some.length)} of ${count(facts.size)} differences are listed. A JSON Patch holds all of them.</p>` : ''}
<table><thead><tr><th>What</th><th>Where</th><th>Old</th><th>New</th></tr></thead><tbody>
${some.map((d) => `<tr><td class="${d.kind}">${signed[d.kind]} ${signs[d.kind]}</td><td>${safe(d.path)}</td>${side(d.old, 'Old:')}${side(d.new, 'New:')}</tr>`).join('\n')}
</tbody></table></body></html>
`;
}
