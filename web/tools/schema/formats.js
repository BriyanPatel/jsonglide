// The values of `format`. Each function answers whether a text has the form. All of them take time in
// proportion to the text.

const all = (...tests) => (t) => tests.every((f) => (f instanceof RegExp ? f.test(t) : f(t)));
const is = (re) => (t) => re.test(t);

function date(t) {
  const [, y, m, d] = t.match(/^(\d{4})-(\d\d)-(\d\d)$/)?.map(Number) ?? [];
  return m > 0 && m < 13 && d > 0 && d <= [31, y % 4 || (y % 100 === 0 && y % 400) ? 28 : 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}
function time(t) {
  const found = t.match(/^(\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:z|([+-])(\d\d):(\d\d))$/i);
  if (!found) return false;
  const [h, m, s, , oh = 0, om = 0] = found.slice(1).map((x) => (/^\d/.test(x ?? '') ? Number(x) : undefined));
  if (h > 23 || m > 59 || s > 60 || oh > 23 || om > 59) return false;
  // A leap second is the last one of a day in UTC.
  return s < 60 || (((h * 60 + m - (found[4] === '-' ? -1 : 1) * (oh * 60 + om)) % 1440) + 1440) % 1440 === 1439;
}
const duration = is(/^P(?:\d+W|(?:\d+Y(?:\d+M(?:\d+D)?)?|\d+M(?:\d+D)?|\d+D)(?:T(?:\d+H(?:\d+M(?:\d+S)?)?|\d+M(?:\d+S)?|\d+S))?|T(?:\d+H(?:\d+M(?:\d+S)?)?|\d+M(?:\d+S)?|\d+S))$/);

// ---- names of computers

const LABEL = /^(?!-)[a-z\d-]{1,63}(?<!-)$/i;
// Before draft 7 nothing was said about names in other scripts.
const hostname = (t, draft = 7) => t.length < 254 && t.split('.').every((l) => LABEL.test(l) && (draft < 7 || l.slice(2, 4) !== '--' || (/^xn--./i.test(l) && l.length > 4 && foreign(l))));
// How many letters a label in another script takes in ASCII, by RFC 3492, and back.
const BASE = 36, turn = (delta, n, first) => { let k = 0; for (delta = Math.floor(delta / (first ? 700 : 2)), delta += Math.floor(delta / n); delta > 455; k += BASE) delta = Math.floor(delta / 35); return k + Math.floor(36 * delta / (delta + 38)); };
function spelled(label) {
  const letters = [...label].map((c) => c.codePointAt(0)), basic = letters.filter((c) => c < 128).length;
  let out = basic ? basic + 1 : 0, n = 128, delta = 0, bias = 72, done = basic;
  while (done < letters.length) {
    const next = Math.min(...letters.filter((c) => c >= n));
    delta += (next - n) * (done + 1);
    n = next;
    for (const c of letters) {
      if (c < n) delta++;
      if (c !== n) continue;
      let q = delta;
      for (let k = BASE; ; k += BASE) { const least = Math.max(1, Math.min(26, k - bias)); out++; if (q < least) break; q = Math.floor((q - least) / (BASE - least)); }
      bias = turn(delta, done + 1, done === basic);
      delta = 0;
      done++;
    }
    delta++;
    n++;
  }
  return out + 4;
}
function foreign(label) {
  const text = label.slice(4), cut = text.lastIndexOf('-'), out = cut > 0 ? [...text.slice(0, cut)] : [];
  let n = 128, i = 0, bias = 72;
  for (let at = cut > 0 ? cut + 1 : 0; at < text.length;) {
    const was = i;
    for (let w = 1, k = BASE; ; k += BASE) {
      const c = text[at++], d = /[a-z]/i.test(c ?? '') ? c.toLowerCase().charCodeAt(0) - 97 : /\d/.test(c ?? '') ? Number(c) + 26 : -1;
      if (d < 0) return false;
      i += d * w;
      const least = Math.max(1, Math.min(26, k - bias));
      if (d < least) break;
      w *= BASE - least;
    }
    bias = turn(i - was, out.length + 1, was === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    if (n > 0x10ffff) return false;
    out.splice(i++, 0, String.fromCodePoint(n));
  }
  const l = out.join('');
  return out.some((c) => c > '\x7f') && letters(l) && (!RIGHT.test(l) || order(l));
}
// What RFC 5892 allows in a label, with the letters that depend on their neighbours.
const PLAIN = /^[\p{Ll}\p{Lo}\p{Lm}\p{Mn}\p{Mc}\p{Nd}\-·͵׳״・\u200c\u200d\u06fd\u06fe\u0f0b\u3007]+$/u, NEVER = /[\u0640\u07fa\u302e\u302f\u3031-\u3035\u303b]/;
function letters(l) {
  return PLAIN.test(l) && l.normalize('NFC') === l && !NEVER.test(l) && !/^\p{M}/u.test(l) && !/^-|-$|^..--/.test(l) && !/(?<!l)·|·(?!l)/.test(l) && !/͵(?!\p{Script=Greek})/u.test(l) && !/(?<!\p{Script=Hebrew})[׳״]/u.test(l)
    && (!/・/.test(l) || /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(l.replaceAll('・', ''))) && !(/[\u0660-\u0669]/.test(l) && /[\u06f0-\u06f9]/.test(l))
    && !/(?<![\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d\u0dca\u1039\u17d2])\u200d/.test(l) && !/(?<![\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d\u0dca\u1039\u17d2]|[\p{Script=Arabic}\p{Script=Syriac}])\u200c/u.test(l);
}
// Scripts that run from right to left: such a label starts with a letter of its own and has no others,
// and in a name with one no label starts with a digit (RFC 5893).
const RIGHT = /[\u05d0-\u05ea\u0620-\u064a\u0660-\u0669\u066e-\u06d3\u06fa-\u08c7\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
const order = (l) => !/^\p{Nd}/u.test(l) && (!RIGHT.test(l) || (RIGHT.test([...l][0]) && !/[a-z]|\p{Script=Latin}|\p{Script=Greek}|\p{Script=Cyrillic}/u.test(l) && !(/\d/.test(l) && /[\u0660-\u0669]/.test(l))));
function anyHost(t) {
  if (t.length > 1000) return false;
  const all = t.replace(/[\u200b\u00ad\ufe00-\ufe0f]/g, '').normalize('NFKC').toLowerCase().split(/[.。．｡]/), right = all.some((l) => RIGHT.test(l));
  return all.join('.').length < 254 && all.every((l) => (/^[\x00-\x7f]*$/.test(l) ? hostname(l) : letters(l) && spelled(l) < 64) && (!right || order(l)));
}

// ---- addresses

const four = is(/^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/);
function six(t) {
  const last = t.lastIndexOf(':') + 1;
  if (t.includes('.')) { if (!four(t.slice(last))) return false; t = `${t.slice(0, last)}0:0`; }
  const [a, b, more] = t.split('::'), groups = (x) => (x ? x.split(':') : []);
  if (more !== undefined) return false;
  const list = [...groups(a), ...groups(b)];
  return list.every((g) => /^[\da-f]{1,4}$/i.test(g)) && (b === undefined ? list.length === 8 : list.length < 8);
}
const local = (own) => (t) => { const at = t.lastIndexOf('@'); return at > 0 && at < 320 && own.test(t.slice(0, at)); };
const domain = (host) => (t) => { const d = t.slice(t.lastIndexOf('@') + 1), ip = d.match(/^\[(IPv6:)?(.*)\]$/i); return ip ? (ip[1] ? six : four)(ip[2]) : host(d); };
const email = all(local(/^(?:[\w!#$%&'*+/=?^`{|}~-]+(?:\.[\w!#$%&'*+/=?^`{|}~-]+)*|"(?:[\x20\x21\x23-\x5b\x5d-\x7e]|\\[\x20-\x7e])*")$/), domain(hostname));
const anyEmail = all(local(/^(?:[\w!#$%&'*+/=?^`{|}~\u0080-\u{10ffff}-]+(?:\.[\w!#$%&'*+/=?^`{|}~\u0080-\u{10ffff}-]+)*|"(?:[^\x00-\x1f"\\\x7f]|\\[^\x00-\x1f\x7f])*")$/u), domain(anyHost));

// RFC 3986, and RFC 3987 with letters of all scripts.
function link(more, scheme) {
  // Looks for what is wrong. An expression for a whole address would need a stack as long as the text.
  const only = (others) => { const wrong = new RegExp(`[^\\w.~!$&'()*+,;=:@/?%${others}-]|%(?![\\da-fA-F]{2})`, 'u'); return { test: (t) => !wrong.test(t) }; };
  const script = more ? '\\u00a0-\\ud7ff\\uf900-\\ufdcf\\ufdf0-\\uffef\\u{10000}-\\u{efffd}' : '';
  const ok = only(script), own = only(more ? `${script}\\ue000-\\uf8ff\\u{f0000}-\\u{10fffd}` : '');
  return (t) => {
    const [, name, , where, path, query = '', mark = ''] = t.match(/^(?:([^:/?#]+):)?(\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#([^]*))?$/) ?? [];
    if (path === undefined || (name === undefined ? scheme : !/^[a-z][a-z\d+.-]*$/i.test(name))) return false;
    if (![path, mark].every((x) => ok.test(x)) || !own.test(query) || /\?/.test(path)) return false;
    if (where === undefined) return !path.startsWith('//');
    const [, user, ip, host] = where.match(/^(?:([^@]*)@)?(?:\[([^\]]*)\]|([^:@[\]]*))(?::\d*)?$/) ?? [];
    return ip !== undefined ? six(ip) || /^v[\da-f]+\.[\w.~!$&'()*+,;=:-]+$/i.test(ip) : host !== undefined && ok.test(host) && !/[/@]/.test(host) && (user === undefined || (ok.test(user) && !/[/@]/.test(user)));
  };
}
const NAME = '(?:\\w|%[\\da-f]{2})(?:\\.?(?:\\w|%[\\da-f]{2}))*(?::[1-9]\\d{0,3}|\\*)?';
const TEMPLATE = new RegExp(`^(?:[^\\x00-\\x20"%<>\\\\^\`{|}\\x7f]|%[\\da-f]{2}|\\{[+#./;?&=,!@|]?${NAME}(?:,${NAME})*\\})*$`, 'i');
const pointer = (t) => /^(?:$|\/)/.test(t) && !/~(?![01])/.test(t), relative = (t) => /^(?:0|[1-9]\d*)(?:#?$|\/)/.test(t) && !/~(?![01])/.test(t);

export const formats = {
  date, time, duration, email, hostname, regex: (t) => { try { return !!new RegExp(t, 'u'); } catch { return false; } },
  'date-time': (t) => /^t$/i.test(t[10] ?? '') && date(t.slice(0, 10)) && time(t.slice(11)), 'idn-email': anyEmail, 'idn-hostname': anyHost, ipv4: four, ipv6: six,
  uri: link(false, true), 'uri-reference': link(false, false), iri: link(true, true), 'iri-reference': link(true, false), 'uri-template': is(TEMPLATE),
  uuid: is(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i), 'json-pointer': pointer, 'relative-json-pointer': relative,
};
// How a message calls them.
export const called = {
  date: 'a date such as 2026-12-30', time: 'a time such as 10:20:30Z', 'date-time': 'a date and time such as 2026-12-30T10:20:30Z', duration: 'a duration such as P3DT4H', email: 'an e-mail address', 'idn-email': 'an e-mail address', hostname: 'the name of a computer',
  'idn-hostname': 'the name of a computer', ipv4: 'an IPv4 address', ipv6: 'an IPv6 address', uri: 'a whole web address (URI)', 'uri-reference': 'a web address (URI)', iri: 'a whole web address (IRI)', 'iri-reference': 'a web address (IRI)', 'uri-template': 'a template of a web address',
  uuid: 'a UUID', 'json-pointer': 'a JSON pointer', 'relative-json-pointer': 'a relative JSON pointer', regex: 'a regular expression',
};
