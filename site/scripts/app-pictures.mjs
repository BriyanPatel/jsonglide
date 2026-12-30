// The pictures of the app: each tool is used as a person would, with the files of app-samples.mjs, and photographed.
// Every step waits for the words the page counts on, so this stops when the app no longer does what the page says.

import { makeLights } from '../src/sample.js';
import { asCsv, nextYear, schema, withSlips } from './app-samples.mjs';

export const W = 1600, H = 1000;
const lights = makeLights();

// `keep(png name, page)` saves what is on the screen. Returns where the parts are, as shares of the picture.
export async function appPictures(browser, address, theme, keep) {
  const boxes = {};
  async function start(name, text, { phone = false, height = H } = {}) {
    const context = await browser.newContext({ viewport: phone ? { width: 390, height: 580 } : { width: W, height }, deviceScaleFactor: 2, colorScheme: theme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(address);
    await page.waitForSelector('body[data-ready=yes]');
    await page.setInputFiles('#file', { name, mimeType: 'text/plain', buffer: Buffer.from(text) });
    await page.waitForSelector('body[data-state=map]');
    await page.waitForTimeout(700);
    // The reading time of this computer is not a number of the page.
    await page.evaluate(() => { const said = document.getElementById('said'); if (/^Read in/.test(said.textContent)) said.textContent = ''; });
    return page;
  }
  const tool = async (page, title) => {
    if (await page.isVisible('#tools')) { await page.click('#tools'); await page.locator('#tools-menu').getByRole('menuitem', { name: title }).click(); }
    else { await page.tap('#more'); await page.waitForTimeout(500); await page.tap('#more-tools'); await page.waitForTimeout(500); await page.locator('#more-menu').getByText(title).first().tap(); }
    await page.locator('#tool-title', { hasText: title }).waitFor();
    await page.waitForTimeout(500);
  };
  const choose = async (page, button, name, text) => {
    const choosing = page.waitForEvent('filechooser');
    await page.locator('#tool').getByRole('button', { name: button }).click();
    await (await choosing).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  };
  const says = async (page, where, words) => { await page.locator(where).filter({ hasText: words }).first().waitFor(); };
  const box = async (page, name, ...parts) => {
    const r = [];
    for (const p of parts) { const b = await page.locator(p).first().boundingBox(); if (!b) throw new Error(`The app has no ${p}`); r.push(b); }
    const x = Math.max(0, Math.min(...r.map((b) => b.x)) - 6), y = Math.max(0, Math.min(...r.map((b) => b.y)) - 6);
    const right = Math.min(W, Math.max(...r.map((b) => b.x + b.width)) + 6), foot = Math.min(H, Math.max(...r.map((b) => b.y + b.height)) + 6);
    boxes[name] = [x / W, y / H, (right - x) / W, (foot - y) / H].map((v) => Number(v.toFixed(4)));
  };
  const still = async (page) => { await page.evaluate(() => document.activeElement?.blur()); await page.waitForTimeout(500); };
  const done = async (page, name) => { await still(page); await keep(page, name); await page.context().close(); };

  const jobs = [
    async () => {
      const page = await start('lights.json', lights);
      await page.click('#toggle-source');
      await page.fill('#query', 'dark');
      await page.press('#query', 'Enter');
      await page.waitForTimeout(1800);
      await box(page, 'toggle-source', '#source');
      await done(page, 'app');
    },
    async () => { for (const phone of [false, true]) {
      const page = await start('lights-2026.json', lights, { phone, height: 900 });
      await tool(page, 'Compare two files');
      await choose(page, 'Choose the second file', 'lights-2027.json', nextYear());
      for (const w of ['271', '250', '622']) await says(page, '.cmp-kinds', w);
      // The second difference is the light that is lit again. Its old and new value stay in the panel while the whole map is shown.
      if (!phone) { await page.focus('#map'); for (const key of ['n', 'n']) { await page.keyboard.press(key); await page.waitForTimeout(300); } await says(page, '.cmp-side.new', '"lit"'); await page.waitForTimeout(1200); await page.focus('#map'); await page.keyboard.press('f'); }
      await page.waitForTimeout(1500);
      await done(page, phone ? 'compare-phone' : 'compare');
    } },
    async () => { for (const phone of [false, true]) {
      const page = await start('lights.json', withSlips(), { phone, height: 900 });
      await tool(page, 'Check the data');
      for (const w of ['has heigth where the others have height', 'not in the calendar', 'have no period', 'colour is whtie', 'height is text']) await says(page, '#tool .odd > li p', w);
      const spot = page.locator('#tool').getByRole('button', { name: '$.seas.azores.lights[502].heigth' });
      await (phone ? spot.tap() : spot.click());
      await page.waitForTimeout(2000);
      await done(page, phone ? 'check-phone' : 'check');
    } },
    async () => {
      const page = await start('hebrides.csv', asCsv());
      await page.fill('#query', '$[12].name');
      await says(page, '#found', 'Path found');
      await page.waitForTimeout(1500);
      if (await page.isVisible('#dismiss')) await page.click('#dismiss');
      await page.click('#origin');
      await says(page, '#origin-note', '1,150 rows and 9 columns, separated by commas');
      await page.waitForTimeout(400);
      await box(page, 'formats', '#name', '#origin-note');
      await keep(page, 'formats');
      await page.context().close();
    },
    async () => {
      const page = await start('lights.json', lights);
      await page.locator('#views').getByText('Table').click();
      const head = page.locator('.grid-head [role=columnheader]').filter({ hasText: /^height/ });
      await head.click(); await head.click();
      await page.locator('#stage input').first().fill('Reef');
      await says(page, '#stage', 'of 2,300 rows');
      await page.waitForTimeout(700);
      boxes.table = [0, 0.045, 0.72, 0.62];
      await done(page, 'table');
    },
    async () => {
      const page = await start('lights.json', lights);
      await tool(page, 'Filter with jq');
      await page.keyboard.type('.seas | map_values(.lights | {lights: length, red: map(select(.colour == "red")) | length})');
      await says(page, '.jq-out', '"red": 591');
      await page.locator('#tool-acts').getByRole('button', { name: 'Show as a map' }).click();
      await says(page, '#tool-said', 'on the map');
      await page.waitForTimeout(1200);
      await box(page, 'jq', '#tool');
      await done(page, 'jq');
    },
    async () => {
      const page = await start('lights.json', lights);
      await tool(page, 'Make types');
      for (const w of ['Go', 'Rust', 'Kotlin', 'TypeScript']) await page.locator('#tool').getByText(w, { exact: true }).click();
      await says(page, '#tool .tool-code', 'keepers?: Keeper[]');
      const more = page.locator('#tool summary').first();
      if (await page.locator('#tool details[open]').count()) await more.click();
      await page.fill('#query', '$.seas.biscay.lights[214]');
      await page.waitForTimeout(1600);
      await box(page, 'types', '#tool');
      await done(page, 'types');
    },
    async () => {
      const page = await start('lights.json', withSlips());
      await tool(page, 'JSON Schema');
      await choose(page, 'Open a schema', 'lights.schema.json', schema);
      await says(page, '#tool .list-row', 'must be "white", "red" or "green"');
      await page.locator('#tool .list-row').filter({ hasText: 'whtie' }).click();
      await page.waitForTimeout(1800);
      await box(page, 'schema', '#tool');
      await done(page, 'schema');
    },
  ];
  // Three at a time.
  await Promise.all([0, 1, 2].map(async () => { for (let job; (job = jobs.shift());) await job(); }));
  return boxes;
}
