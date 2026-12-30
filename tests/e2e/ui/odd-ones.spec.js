// "Check the data" in the page: findings lead to places, marks are on the map, and it can be stopped.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const said = (app) => app.$('#tool-said');
const items = (app) => app.$('#tool .odd > li');
const users = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `User ${'abcdefg'[i % 7]}`, email: `u${i}@example.com`, price: i % 40 + 0.5 }));
const odd = (() => {
  const all = users(300);
  delete all[17].email;
  all[40].price = '12.50';
  for (const i of [5, 60, 61, 90, 200]) all[i].name = null;
  return JSON.stringify({ users: all });
})();
const check = async (app) => { await app.$('#map').focus(); await app.page.keyboard.press('o'); await expect(app.$('#tool')).toBeVisible(); };

test('a finding tells what is odd, leads to its places and marks them @everywhere', async ({ app }) => {
  await app.open('users.json', odd);
  await app.$('#tools').click();
  await app.$('#tools-menu').getByRole('menuitem', { name: 'Check the data' }).click();
  await expect(said(app)).toHaveText('3 things stand out in 1,501 values. That is unusual, not always wrong.');
  await expect(items(app).locator('p')).toHaveText(['price is text in 1 of 300 users, a number in the others', '1 of 300 users has no email', 'name is null in 5 of 300 users']);
  await expect(app.$('#tool-legend')).toHaveText('Look here 7');
  const place = app.$('#tool').getByRole('button', { name: '$.users[40].price' });
  await expect(place).toContainText('"12.50"');
  await place.click();
  await expect.poll(() => app.crumbs()).toEqual(['$', 'users', '[40]', 'price']);
  await expect(place).toHaveAttribute('aria-current', 'true');
  // All places of one finding, by key, and back to where one was.
  await app.$('#tool').getByRole('button', { name: 'Show all 5' }).press('Enter');
  await expect(app.$('#tool .list')).toBeFocused();
  await expect(app.$('#tool-legend')).toHaveText('Look here 5');
  await app.page.keyboard.press('End');
  await expect.poll(() => app.crumbs()).toEqual(['$', 'users', '[200]', 'name']);
  await app.$('#tool').getByRole('button', { name: 'Back to all findings' }).click();
  await expect(app.$('#tool').getByRole('button', { name: 'Show all 5' })).toBeFocused();
  await expect(app.$('#tool-legend')).toHaveText('Look here 7');
});

test('a clean file is called clean, another file is checked at once, and old places go', async ({ app }) => {
  await app.open('clean.json', JSON.stringify({ users: users(300) }));
  await check(app);
  await expect(app.$('.tool-empty')).toContainText('Nothing looks wrong');
  await expect(app.$('.tool-empty')).toContainText('300 similar objects in 1 group');
  await app.open('small.json', '{"a":1}');
  await expect(app.$('.tool-empty')).toContainText('There is no list of similar objects here');
  await app.open('users.json', odd);
  await expect(items(app)).toHaveCount(3);
  // A mistake mended on the map: the other places still hold, and a new run drops it.
  await app.edit('$.users[40].price', '12.5', { as: 'json' });
  await expect(app.$('#tool-stale')).toBeVisible();
  await expect(items(app)).toHaveCount(3);
  await app.$('#tool-again').click();
  await expect(items(app)).toHaveCount(2);
  await app.$('#arrange').click();
  await app.$('[data-do=format]').click();
  await expect(app.$('#tool-stale')).toBeVisible();
  await expect(items(app)).toHaveCount(0);
  await app.$('#tool-again').click();
  await expect(items(app)).toHaveCount(2);
});

test('text from the file stays text', async ({ app }) => {
  const all = users(100).map((u) => ({ ...u, '<img src=x onerror=alert(1)>': 1 }));
  all[3]['<img src=x onerror=alert(1)>'] = '<b>bold</b>';
  await app.open('sly.json', JSON.stringify(all));
  await check(app);
  await expect(items(app).locator('p')).toHaveText('<img src=x onerror=alert(1)> is text in 1 of 100 items, a number in the others');
  await expect(app.$('#tool-body img, #tool-body b b')).toHaveCount(0);
});

test('a million values are checked while the page goes on, and the check can be stopped', async ({ app, page }) => {
  test.setTimeout(90_000);
  const all = users(250_000);
  for (let i = 0; i < 1000; i++) delete all[i * 250 + 3].email;
  await app.open('large.json', JSON.stringify({ users: all }));
  await page.evaluate(() => { let last = performance.now(); globalThis.longest = 0; const tick = () => { const now = performance.now(); globalThis.longest = Math.max(globalThis.longest, now - last); last = now; setTimeout(tick, 5); }; tick(); });
  await check(app);
  await app.$('#tool-stop').click();
  await expect(said(app)).toHaveText('Stopped');
  await expect(items(app)).toHaveCount(0);
  await app.$('#tool-acts').getByRole('button', { name: 'Check again' }).click();
  await expect(items(app).locator('p')).toHaveText('1,000 of 250,000 users have no email', { timeout: 40_000 });
  await app.$('#tool').getByRole('button', { name: 'Show all 1,000' }).click();
  await app.$('#tool .list').press('End');
  await expect.poll(() => app.crumbs()).toEqual(['$', 'users', '[249753]']);
  expect(await page.evaluate(() => globalThis.longest)).toBeLessThan(400);
});

onPhone('on a phone the findings are a sheet that makes way for the place', async ({ phone }) => {
  await phone.start();
  await phone.open('users.json', odd, { button: '#choose' });
  await phone.menu('tools');
  await phone.$('#more-menu [data-act="tool:odd-ones"]').tap();
  await expect(items(phone)).toHaveCount(3);
  await phone.still('#tool');
  await checkTargets(phone, 'findings', false);
  await phone.$('#tool').getByRole('button', { name: '$.users[40].price' }).tap();
  await expect(phone.$('#inspector')).toBeVisible();
  await expect(phone.$('#tool')).toHaveClass(/low/);
});
