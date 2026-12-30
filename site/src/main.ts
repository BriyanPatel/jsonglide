// The page itself: theme, visitor notice, the stage of the opening, the line between the sections, and the loader that
// brings the code of a section when the section comes near. What a section does stands in src/parts/<name>.ts.

import { analytics } from './analytics';
import { Page } from './stage/page';
import { onTheme, themeSwitch } from './theme';

const root = document.documentElement;
themeSwitch(document.getElementById('theme')!);
void analytics();

// ---- the opening. It needs WebGL 2 and movement, see the script in the head. Without it finished pictures stand there.
if (root.classList.contains('moves')) {
  const fall = (e: unknown) => { console.warn('The moving stage did not start:', e); root.classList.remove('on'); root.classList.replace('moves', 'rests'); };
  try {
    const page = new Page();
    onTheme(() => void page.paint());
    if (location.search.includes('keep')) Object.assign(window, { page });
    page.start().catch(fall);
  } catch (e) { fall(e); }
}
// The bar gets a ground of its own when the page has moved away from the top, also after a jump far down.
const away = () => { root.classList.toggle('away', scrollY > (root.classList.contains('moves') ? innerHeight * .3 : 40)); };
addEventListener('scroll', away, { passive: true });
away();

// ---- the sections
type Part = { default: (part: HTMLElement) => void };
const code = import.meta.glob<Part>('./parts/[a-z]*.ts');
const near = new IntersectionObserver((seen) => {
  for (const e of seen) {
    if (!e.isIntersecting) continue;
    near.unobserve(e.target);
    const part = e.target as HTMLElement;
    code[`./parts/${part.dataset.part}.ts`]().then((m) => m.default(part)).catch((error) => console.warn(`The section "${part.dataset.part}" has no code:`, error));
  }
}, { rootMargin: '150% 0px' });
document.querySelectorAll<HTMLElement>('[data-part]').forEach((p) => { if (code[`./parts/${p.dataset.part}.ts`]) near.observe(p); });

// The line between the sections, once the first view stands.
const later = () => void import('./roads').then((m) => m.roads());
if ('requestIdleCallback' in window) requestIdleCallback(later, { timeout: 2500 }); else setTimeout(later, 600);

// ---- the film, when features.json has it switched on
document.getElementById('watch')?.addEventListener('click', () => void import('./film').then((m) => m.film()));
