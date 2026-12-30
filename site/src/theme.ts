// Light and dark. The first choice is made in the head of index.html, before anything is painted.
const KEY = 'jsonglide.site.theme', root = document.documentElement, hears = new Set<() => void>();

export const theme = () => (root.dataset.theme === 'dark' ? 'dark' : 'light');
// Calls back after a change. Returns a function that ends it.
export function onTheme(f: () => void) { hears.add(f); return () => { hears.delete(f); }; }

function paint(name: string) { if (name === root.dataset.theme) return; root.dataset.theme = name; hears.forEach((f) => f()); }
export function themeSwitch(button: HTMLElement) {
  button.addEventListener('click', () => {
    const next = theme() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
    paint(next);
  });
  // Without a choice of its own the page follows the system.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    let kept = null;
    try { kept = localStorage.getItem(KEY); } catch { /* private mode */ }
    if (!kept) paint(e.matches ? 'dark' : 'light');
  });
}
