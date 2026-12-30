// YAML in the page: opening, what is said about it, saving, and files that cannot be read.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const release = `# Release of the harbour service
defaults: &defaults
  retries: 3
  timeout: 12.50   # seconds
service:
  <<: *defaults
  id: 12345678901234567890
  mode: 0644
  enabled: yes
  note: |
    First line
      second line
---
kind: Secret
value: !vault abc
`;
const notes = (app) => app.$('#origin-note p').allTextContents();

test('a YAML file opens, tells what JSON lacks, and is saved as YAML again @everywhere', async ({ app }) => {
  await app.open('release.yml', release);
  await expect(app.$('#said')).toHaveText('release.yml is YAML. The map shows it as JSON. It holds 2 documents, which the map shows as a list.');
  await app.$('#origin').click();
  await expect(app.$('#origin-note')).toBeVisible();
  expect(await notes(app)).toEqual(['This file is YAML. The map and the source show it as JSON.', 'It holds 2 documents, which the map shows as a list.', '1 tag is left out: !vault.', '2 comments are left out.', '1 merge key is filled in.', '1 number is written the way of JSON, with the same value: 0644 is 644.', 'In YAML 1.2, yes, no, on and off are text. 1 value is such a word.']);
  expect(await app.source()).toContain('"timeout": 12.50,\n      "id": 12345678901234567890,');
  // Without the filling in, the same file has the merge key as it stands there.
  await app.$('#origin-note').getByLabel('Fill in merge keys').uncheck();
  await expect.poll(() => app.source()).toContain('"<<": {\n        "retries": 3');
  await app.edit('$[1].kind', 'on');
  await app.page.keyboard.press('ControlOrMeta+s');
  await expect(app.$('#loss-title')).toHaveText('Before you save this as YAML');
  await expect(app.$('#loss-notes li')).toHaveText(['The file you opened had 1 tag (!vault) and 2 comments. They are not in this one.', '1 alias of the file you opened is written out in full.']);
  const file = await app.download(() => app.$('#loss').getByRole('button', { name: 'Save anyway' }).click());
  expect(file.name).toBe('release.yml');
  expect(file.bytes.toString()).toBe('---\ndefaults:\n  retries: 3\n  timeout: 12.50\nservice:\n  "<<":\n    retries: 3\n    timeout: 12.50\n  id: 12345678901234567890\n  mode: 644\n  enabled: "yes"\n  note: |\n    First line\n      second line\n---\nkind: "on"\nvalue: abc\n');
});

test('JSON is saved as YAML, and what YAML does not allow is said before', async ({ app }) => {
  await app.open('ship.json', '{"name":"no","holds":[{"n":1.500},[]]}');
  const file = await app.save('yaml');
  expect([file.name, file.bytes.toString()]).toEqual(['ship.yaml', 'name: "no"\nholds:\n  - "n": 1.500\n  - []\n']);
  await app.open('twice.json', '{"a":1,"a":2}');
  await app.$('#save').click();
  await app.$('[data-save=yaml]').click();
  await expect(app.$('#loss-notes')).toContainText('1 key is repeated inside an object');
});

test('a broken YAML file shows the line and the reason, and one made to explode is refused', async ({ app }) => {
  await app.open('bad.yaml', 'route:\n  - name: Lisbon\n  - name: Brest: north\n', { state: 'refused' });
  await expect(app.$('#refused-title')).toHaveText('A colon followed by a space cannot stand inside a text without quotes');
  await expect(app.$('#refused-place')).toHaveText('Line 3, column 16 of bad.yaml');
  await expect(app.$('#excerpt .bad')).toContainText('- name: Brest: north');
  const bomb = ['a0: &a0 [lol]', ...Array.from({ length: 20 }, (_, i) => `a${i + 1}: &a${i + 1} [${Array(10).fill(`*a${i}`)}]`)].join('\n');
  await app.open('bomb.yaml', bomb, { state: 'refused', button: '#refused-open' });
  await expect(app.$('#refused-title')).toContainText('repeat its parts so often');
  await app.open('empty.yaml', '', { state: 'refused', button: '#refused-open' });
  await expect(app.$('#refused-title')).toHaveText('This file is empty');
});

test('while a large YAML file is read the map moves, and it can be stopped', async ({ app }) => {
  await app.open('first.json', '{"stays":true}');
  const row = '- {id: 48213, name: "Aft hold", tags: [cork, tile], weight: 12.50}\n';
  await app.open('large.yaml', row.repeat(6e5), { state: null });
  await expect(app.$('#busy-text')).toHaveText('Reading YAML');
  // The core answers and draws while the parser runs beside it.
  const before = await app.where('$');
  await app.$('#in').click();
  await expect.poll(async () => (await app.where('$')).zoom).toBeGreaterThan(before.zoom * 1.2);
  await expect(app.$('#busy')).toBeVisible();
  await app.$('#busy-stop').click();
  await expect(app.$('#said')).toHaveText('Stopped');
  await expect(app.$('#name')).toHaveText('first.json');
  // The same file again, to the end.
  await app.open('large.yaml', row.repeat(6e5));
  await expect(app.$('#stats')).toContainText('4,200,001 values');
});

onPhone('on a phone the notes about YAML are in the menu', async ({ phone }) => {
  await phone.start();
  await phone.open('release.yml', release, { button: '#choose' });
  await phone.menu();
  await expect(phone.$('#more-origin')).toContainText('2 comments are left out.');
  await checkTargets(phone, 'menu', false);
});
