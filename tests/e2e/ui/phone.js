// A phone for the tests: a page with touch, and the hands that use it.
// Chromium gets real touch input through its debugger. WebKit has no such door in Playwright beyond
// a tap, so there the same pointer events are made in the page.
import { App, expect, test as base } from './app.js';

export { expect };
export const test = base.extend({
  size: [[390, 844], { option: true }],
  still: [false, { option: true }],
  phone: async ({ browser, size: [width, height], still, address, faults }, use) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 3, reducedMotion: still ? 'reduce' : 'no-preference', acceptDownloads: true });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') faults.push(m.text()); });
    page.on('pageerror', (e) => faults.push(e.message));
    const phone = new Phone(page);
    phone.from = address;
    await use(phone);
    await context.close();
  },
});

export class Phone extends App {
  // Fingers: `at` is a list of points, one per finger. Give fewer points and the others lift.
  async fingers(at) {
    this.down ??= [];
    const engine = this.page.context().browser().browserType().name();
    if (engine === 'chromium') {
      this.cdp ??= await this.page.context().newCDPSession(this.page);
      const type = at.length > this.down.length ? 'touchStart' : at.length < this.down.length ? 'touchEnd' : 'touchMove';
      const points = (type === 'touchEnd' ? this.down : at).map(([x, y], id) => ({ x, y, id }));
      // For an end, the debugger wants the fingers that leave. None means all.
      await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type !== 'touchEnd' ? points : at.length ? points.slice(at.length) : [] });
    } else {
      await this.page.evaluate(({ was, at }) => {
        const send = (type, [x, y], id, target) => (target ?? document.elementFromPoint(x, y)).dispatchEvent(new PointerEvent(type, { pointerId: 100 + id, pointerType: 'touch', isPrimary: id === 0, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, composed: true }));
        const held = (globalThis.held ??= []);
        // Pointers made by a script cannot be captured, so the first element keeps them by hand.
        Element.prototype.setPointerCapture = () => {};
        for (let i = 0; i < Math.max(was.length, at.length); i++) {
          if (i >= was.length) { held[i] = document.elementFromPoint(...at[i]); send('pointerdown', at[i], i, held[i]); }
          else if (i >= at.length) send('pointerup', was[i], i, held[i]);
          else if (was[i][0] !== at[i][0] || was[i][1] !== at[i][1]) send('pointermove', at[i], i, held[i]);
        }
      }, { was: this.down, at });
    }
    this.down = at;
  }

  // Chromium hands moves over once a frame, so the last one may still be on its way.
  settle() { return this.page.waitForTimeout(50); }

  async swipe([x, y], [dx, dy], { steps = 8, pause = 12, rest = 0 } = {}) {
    await this.fingers([[x, y]]);
    for (let i = 1; i <= steps; i++) { await this.fingers([[x + dx * i / steps, y + dy * i / steps]]); await this.page.waitForTimeout(pause); }
    await this.page.waitForTimeout(rest);
    await this.fingers([]);
  }

  async tapAt(path, times = 1) {
    const p = await this.spot(path);
    for (let i = 0; i < times; i++) { await this.fingers([[p.x, p.y]]); await this.fingers([]); await this.page.waitForTimeout(60); }
  }

  // Opens the menu, and one of its pages.
  async menu(page) {
    await this.$('#more').tap();
    await expect(this.$('#more-menu')).toBeVisible();
    if (page) { await this.$(`#more-menu [data-to=${page}]`).tap(); await expect(this.$(`#more-menu [data-page=${page}]`)).toBeVisible(); }
    await this.still('#more-menu');
  }

  // Waits until an element stands still.
  async still(selector) {
    let last = '';
    await expect.poll(async () => { const now = JSON.stringify(await this.$(selector).boundingBox()); const same = now === last; last = now; return same; }, { intervals: [80] }).toBe(true);
  }

  // The keyboard of a phone takes the lower part of the page away.
  async keyboard(up) {
    this.full ??= this.page.viewportSize();
    await this.page.setViewportSize({ width: this.full.width, height: up ? Math.round(this.full.height * 0.58) : this.full.height });
    await expect(this.$('body')).toHaveAttribute('data-keyboard', up ? 'up' : '');
  }

  // Everything that can be pressed now, with its size and whether a finger there would reach it.
  targets() {
    return this.page.evaluate(() => {
      const top = [...document.querySelectorAll('dialog[open], :popover-open')].at(-1);
      return [...(top ?? document).querySelectorAll('button, select, input:not([type=file], [type=radio]), .switch label')].filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.disabled).map((el) => {
        // A box to tick is pressed by its label as well.
        const label = el.type === 'checkbox' && el.closest('label');
        const r = (label || el).getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { name: el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30), w: r.width, h: r.height, x: r.x, y: r.y, right: r.right, bottom: r.bottom, reached: !!hit && ((label || el).contains(hit) || hit.closest('.find') !== null && el.closest('.find') !== null) };
      });
    });
  }
}

// Text fields are as high as their box, which is the target.
export async function checkTargets(phone, where, inside = true) {
  const { width, height } = phone.page.viewportSize();
  for (const t of await phone.targets()) {
    expect.soft(Math.min(t.h, t.name === 'query' ? 44 : t.w), `${where}: ${t.name} is ${t.w.toFixed(0)} by ${t.h.toFixed(0)}`).toBeGreaterThanOrEqual(t.name === 'query' ? 40 : 43.9);
    if (inside) {
      expect.soft(t.reached, `${where}: ${t.name} is covered`).toBe(true);
      expect.soft(t.x >= -0.5 && t.right <= width + 0.5 && t.y >= -0.5 && t.bottom <= height + 0.5, `${where}: ${t.name} is outside the screen`).toBe(true);
    }
  }
}
