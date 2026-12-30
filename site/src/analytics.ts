// Counting visits. Where the law wants a yes first, this file asks. Elsewhere counting starts by itself and can be
// switched off. An answer given once always wins, and so does the browser's Global Privacy Control.
// Google Analytics runs in count.html, a sandboxed frame that gets fixed names. Nothing a visitor types or drops is
// ever given to it. Until counting starts, no cookie is read or written here.

import config from './analytics.json';

const CHOICE = 'jsonglide.site.statistics', VISITOR = 'jsonglide.site.visitor', SESSION = 'jsonglide.site.session', OURS = 'jsonglide.site.cookie';
const keep = (store: () => Storage, key: string, value?: string | null) => {
  try { if (value === undefined) return store().getItem(key); if (value === null) store().removeItem(key); else store().setItem(key, value); } catch { /* private mode */ }
  return null;
};
const local = () => localStorage, session = () => sessionStorage;

// Google's visitor cookie, on the domain this site shares with keyframery.com, so that one person is one visitor on
// both. Only the visitor number: Google's session cookie has an internal format and is left alone.
const cookie = () => { try { return /(?:^|; )_ga=GA\d\.[\w-]+\.(\d+\.\d+)(?:;|$)/.exec(document.cookie)?.[1]; } catch { return undefined; } };
const bake = (value: string, seconds: number) => { try { document.cookie = `_ga=${value}; Domain=${config.sharedWith}; Path=/; Max-Age=${seconds}; Secure; SameSite=Lax`; } catch { /* no cookies here */ } };

function visitorNumber() {
  const found = cookie();
  if (found) {
    keep(local, VISITOR, null);
    // A cookie that is no longer the one we made belongs to somebody else.
    if (keep(local, OURS) !== found) keep(local, OURS, null);
    return found;
  }
  const made = keep(local, VISITOR) ?? `${crypto.getRandomValues(new Uint32Array(1))[0] >>> 1}.${Math.floor(Date.now() / 1000)}`;
  bake(`GA1.1.${made}`, 2 * 365 * 24 * 3600);
  const stored = cookie() === made;
  keep(local, OURS, stored ? made : null);
  keep(local, VISITOR, stored ? null : made);
  return made;
}

let frame: HTMLIFrameElement | null = null, ready = false, waiting: object[] = [];

function send(message: object) {
  if (!frame) return;
  // The frame has no origin of its own, so there is none to name. It is this page's own file.
  if (ready) frame.contentWindow?.postMessage(message, '*'); else waiting.push(message);
}

function start() {
  if (frame || !document.getElementById('world') || !config.measurementId || location.hostname !== config.host) return;
  const visitor = visitorNumber();
  let visit = keep(session, SESSION);
  if (!visit) keep(session, SESSION, (visit = String(Math.floor(Date.now() / 1000))));
  let from = '';
  try { from = document.referrer && new URL(document.referrer).origin; } catch { /* not an address */ }
  const query = new URLSearchParams(location.search);
  ready = false;
  waiting = [{ start: true, visitor, session: visit, from, ...Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign'].map((k) => [k, query.get(k) ?? ''])) }];
  frame = document.createElement('iframe');
  // Laid out but not seen: a frame without a size reports that its page was read to the end.
  frame.className = 'counter';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'Visit counter';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.src = `${import.meta.env.BASE_URL}count.html`;
  document.body.append(frame);
}

function stop() {
  frame?.remove();
  frame = null;
  ready = false;
  // The cookie goes only if this site made it. One from keyframery.com belongs to the answer given there.
  const ours = keep(local, OURS);
  if (ours && cookie() === ours) bake('', 0);
  keep(local, OURS, null);
  keep(local, VISITOR, null);
  keep(session, SESSION, null);
}

// Some browsers say no for their owner. That holds, whatever was answered before, and nobody needs to be asked.
const refused = () => !!(navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl;
const here = () => !!config.measurementId && location.hostname === config.host;

// Whether to ask. The server answers one word, "count" or "ask", from the country the request came from; the country
// itself never arrives here. See netlify.toml. Anything but a clear "count" means ask.
async function mustAsk() {
  if (!here()) return true;
  try {
    const answer = await fetch(`${import.meta.env.BASE_URL}region`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000) });
    return !(answer.ok && (await answer.text()).trim() === 'count');
  } catch { return true; }
}
// After everything the visitor came for.
const settled = () => new Promise<void>((go) => {
  const calm = () => ('requestIdleCallback' in window ? requestIdleCallback(() => go(), { timeout: 2000 }) : setTimeout(go, 300));
  if (document.readyState === 'complete') calm(); else addEventListener('load', calm, { once: true });
});

type State = 'refused' | 'on' | 'off' | 'unasked';
// The state for this browser, with a switch in the page: used at the foot of the landing page and on the privacy page.
function control(changed: (on: boolean) => void) {
  const button = document.getElementById('ask-again') as HTMLButtonElement | null, text = document.getElementById('ask-state');
  let state: State = refused() ? 'refused' : keep(local, CHOICE) === 'yes' ? 'on' : keep(local, CHOICE) === 'no' ? 'off' : 'unasked';
  const tell = () => {
    if (text) text.textContent = { refused: 'Off, as your browser asks', on: 'On', off: 'Off', unasked: 'Off' }[state];
    if (button) { button.hidden = state === 'refused'; button.textContent = state === 'on' ? 'Switch off' : 'Switch on'; }
  };
  const answer = (yes: boolean) => {
    if (refused()) return;
    keep(local, CHOICE, yes ? 'yes' : 'no');
    state = yes ? 'on' : 'off';
    if (yes) start(); else stop();
    tell();
    changed(yes);
  };
  button?.addEventListener('click', () => answer(state !== 'on'));
  // An answer in another tab counts here too.
  addEventListener('storage', (e) => { if (e.key === CHOICE && e.newValue === 'no') { state = 'off'; stop(); tell(); changed(false); } });
  if (state === 'refused') stop();
  tell();
  return { answer, get state() { return state; }, byDefault() { if (state !== 'unasked') return; state = 'on'; start(); tell(); } };
}

// The privacy page: only the switch. It never counts anything itself.
export async function privacy() {
  const now = control(() => {});
  if (now.state === 'unasked' && !(await mustAsk())) now.byDefault();
}

export async function analytics() {
  const notice = document.getElementById('ask');
  if (!notice) return;
  let go: (() => void) | null = null;
  addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow) return;
    if (e.data === 'sent') go?.();
    if (e.data !== 'counter ready') return;
    ready = true;
    waiting.splice(0).forEach(send);
  });
  // Clicks on three kinds of links, with the place of the link on the page. The names are written in index.html.
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLElement>('a[data-count]');
    if (!link) return;
    // A plain click leaves the page. It waits until the counter has sent it, and never longer than a quarter of a second.
    const leaving = ready && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    if (leaving) { e.preventDefault(); go = () => { go = null; location.href = (link as HTMLAnchorElement).href; }; setTimeout(() => go?.(), 250); }
    send({ event: link.dataset.count, place: link.dataset.place, leaving });
  });

  const now = control(() => { notice.hidden = true; });
  notice.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach((b) => b.addEventListener('click', () => now.answer(b.dataset.answer === 'yes')));
  notice.addEventListener('keydown', (e) => { if (e.key === 'Escape') now.answer(false); });
  await settled();
  if (now.state === 'on') { start(); return; }
  if (now.state !== 'unasked') return;
  if (!(await mustAsk())) { now.byDefault(); return; }
  // The question belongs to the first part of the page. Whoever goes on without an answer has not said yes, and gets
  // the page without it. The footer still has the switch.
  const end = document.getElementById('numbers')!;
  const ask = () => {
    if (now.state !== 'unasked') { removeEventListener('scroll', ask); return; }
    if (!notice.contains(document.activeElement)) notice.hidden = end.getBoundingClientRect().top < innerHeight * 0.6;
  };
  ask();
  addEventListener('scroll', ask, { passive: true });
}
