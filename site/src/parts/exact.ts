// "Type any JSON": what is left after JSON.parse and JSON.stringify, worked out by the visitor's own browser.

type Verdict = { text: string; kind: 'bad' | 'same' | 'lost' | 'restyled'; from: number; to: number };

// A number written in one way only: sign, digits without zeros at the ends, exponent.
function exact(raw: string) {
  const [, sign, whole, part = '', exp = '0'] = raw.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/)!;
  const all = (whole + part).replace(/^0+/, ''), digits = all.replace(/0+$/, '');
  return digits ? `${sign}${digits}e${BigInt(exp) - BigInt(part.length) + BigInt(all.length - digits.length)}` : `${sign}0`;
}

// The content of a JSON text without its style. Repeated keys stay, the order of keys does not count.
// The text is known to be valid.
function content(text: string): string {
  let at = 0;
  const token = () => {
    const m = /[ \t\r\n]*("(?:[^"\\]|\\.)*"|[-\d.eE+]+|true|false|null|[{}[\],:])/y;
    m.lastIndex = at;
    const t = m.exec(text)!;
    at = m.lastIndex;
    return t[1];
  };
  const value = (t: string): string => {
    if (t === '{' || t === '[') {
      const list: string[] = [], end = t === '{' ? '}' : ']';
      for (let n = token(); n !== end; n = token()) {
        if (n === ',') continue;
        if (t === '{') { const key = JSON.stringify(JSON.parse(n)); token(); list.push(`${key}:${value(token())}`); } else list.push(value(n));
      }
      return t + (t === '{' ? list.sort() : list).join() + end;
    }
    return t[0] === '"' ? JSON.stringify(JSON.parse(t)) : /[-\d]/.test(t[0]) ? exact(t) : t;
  };
  return value(token());
}

export function roundtrip(source: string): Verdict {
  const text = source.trim();
  let out: string;
  try { out = JSON.stringify(JSON.parse(text)); } catch { return { text: '', kind: 'bad', from: 0, to: 0 }; }
  if (out === text) return { text: out, kind: 'same', from: 0, to: 0 };
  let from = 0, back = 0;
  while (from < out.length && out[from] === text[from]) from++;
  // The end of a number says nothing on its own: 890 and 000 both end in 0.
  if (!/^[-\d]/.test(text)) while (back < out.length - from && back < text.length - from && out.at(-1 - back) === text.at(-1 - back)) back++;
  return { text: out, kind: content(text) === content(out) ? 'restyled' : 'lost', from, to: out.length - back };
}

const words = {
  bad: 'This is not valid JSON yet.',
  same: 'This one comes back unchanged.',
  lost: 'Data is lost. JSONGlide saves what you typed.',
  restyled: 'The same data, written differently. JSONGlide saves what you typed.',
};

export default function typeAny() {
  const input = document.getElementById('try-in') as HTMLInputElement;
  const out = document.getElementById('try-out')!, said = document.getElementById('try-said')!, form = document.getElementById('try')!, fallen = document.getElementById('fallen')!;
  const show = () => {
    const v = roundtrip(input.value);
    const mark = document.createElement('mark');
    mark.textContent = v.text.slice(v.from, v.to);
    out.replaceChildren(v.text.slice(0, v.from), ...(mark.textContent ? [mark] : []), v.text.slice(v.to));
    form.dataset.is = v.kind;
    // The digits that got lost lie below their place, when they are few and stand far enough to the right.
    const lost = v.kind === 'lost' && /^-?[\d.]+$/.test(input.value.trim()) && v.from > 8 ? input.value.trim().slice(v.from) : '';
    fallen.replaceChildren(...(lost.length < 5 ? [...lost] : []).map((d) => { const key = document.createElement('span'); key.className = 'lit-slab'; key.textContent = d; return key; }));
    form.style.setProperty('--from', String(v.from));
    form.style.setProperty('--signs', String(Math.min(44, Math.max(20, input.value.length, v.text.length))));
    if (said.textContent !== words[v.kind]) said.textContent = words[v.kind];
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.json === input.value)));
  };
  const chips = [...form.querySelectorAll<HTMLButtonElement>('[data-json]')];
  chips.forEach((c) => c.addEventListener('click', () => { input.value = c.dataset.json!; show(); }));
  input.addEventListener('input', show);
  show();
  // They fall once the number is in view.
  new IntersectionObserver((seen, eye) => { if (seen.some((e) => e.isIntersecting)) { eye.disconnect(); fallen.classList.add('fell'); } }, { threshold: 1 }).observe(out);
}
