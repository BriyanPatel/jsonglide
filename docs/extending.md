# Adding a tool, a file format or a view

Each of the three has one place in the page, and a build that finds what lies in its folder. Nothing has to be added to a shared list. The examples here are whole and small: they lie in [`examples/`](../examples), the tests run them, and they are not part of the page.

```sh
node scripts/build.mjs --from examples --out build/examples.html   # the page with the examples
node scripts/sizes.mjs                                             # what each part of the page weighs
```

## What goes where

| | From the start in the page, at most 4 KB | Packed, unpacked on first use |
|---|---|---|
| Tool | `web/tools/<id>.js` | `web/tools/<id>/panel.js`, and if wanted `work.js`, `style.css` |
| Format | `web/formats/<id>.js` | `web/formats/<id>/work.js`, and if wanted `alone.js` |
| View | `web/views/<id>.js` | `web/views/<id>/view.js`, and if wanted `work.js`, `style.css` |
| Blood that reads the open document | `core/<id>.blood`, `core/<id>_calls.blood`, `core/<id>_tests.blood` | |
| Blood that needs only bytes | | `parts/<id>/`, a package that becomes a WebAssembly file of its own |
| Code by others | | `third_party/<name>/page/`, with `third_party/<name>/LICENSE` |
| Tests | `tests/e2e/ui/<id>.spec.js`, `tests/e2e/core/<id>.spec.js` | |
| Notes for the test report | `tests/e2e/notes/<id>.md` | |

`panel.js` and `view.js` run in the page. `work.js` runs in the worker, next to the core. They import what they share by path, such as `'../../bits.js'` or `'../../doc.js'`, and get the copy that is already there. The build knows `import { a, b as c } from './x.js'` on one line, and exports of one name each. An id is lower case and used once among all three kinds. `place` is a number that orders the menu.

## A tool

```js
// web/tools/mark.js
export const tool = { id: 'mark', title: 'Mark values', key: 'm', place: 10 };
```

This puts it into the Tools menu, the menu of phones and the list of keys. `needs: 'nothing'` lets it start without an open map. `when: (facts) => facts.lines` offers it only for some documents, and closes it when another kind opens. Taken keys: `S T V C F L K D N P J O G / ? 0 1 2 9 + -`. The build refuses a key that is used twice. Other keys that work in a tool or a view are told in the list of keys with `help: [[['N', 'P'], 'Next and previous difference']]`.

```js
// web/tools/mark/panel.js
export function open(panel, app) {
  async function run() {
    const found = await panel.work('mark', { letters: 'x' }, { text: 'Looking' });
    if (!found) return;            // stopped, or the panel has said what went wrong
    panel.say(`${found.size} values found`);
    panel.legend(found.counts);
    panel.list({ label: 'Values', size: found.size, row: (i) => ({ mark: 'changed', line: found.rows[i].path }), pick: (i) => found.rows[i].value });
  }
  run();
  return { run };                  // also possible: changed(how), close()
}
```

`open` returns at once and does not wait for its work, so that the tool can be closed meanwhile.

- `panel.body` is the place for fields and results. `list`, `code` and `empty` replace what is in it. `code` can go into an element of yours instead, with `into`, and take colours, with `colour`, see `web/tools/types/panel.js`. Put fields back with `panel.body.prepend(form)`.
- `panel.say`, `error`, `busy`, `legend`, `acts` fill the other places. `panel.work` shows progress, a Stop button and errors by itself.
- `panel.front(form)` puts fields above progress, faults and results, so that they stay in place while a person types. They go with the tool.
- When the element that has the focus goes with an old result, the panel takes the focus, so that keys go on working.
- `run` is what "Run again" does after the document has changed. A tool with `changed(how)` handles that itself and stays open when another file opens. `how` is `open`, `type` (in the source), `map` (an edit there) or `history` (undo and redo).
- A tool that returns `take({ file, text })` gets the files and texts that are dropped or pasted while it is open. `says` is what the page shows then. A description with `drop: 'Compare with'` also gets the files dropped on one half of the map.
- `app` has `name()`, `facts()`, `selection()`, `show(value)`, `place(byte)` (shows a place of the text in the source), `copy(text, said)`, `save({ name, kind, blob })`, `open(bytes, name)` (asks about changes that are not saved, and answers a promise of `true` when it opens), `format()` (the name of the format the document came in, or `''`), `stored()` (stores what stands in an open field, see `putEdit` in `web/app.js`), `work.start(part, call, args)`, `parts` and `on('document' | 'selection' | 'theme' | …, f)`. See the top of `web/app.js`.

```js
// web/tools/mark/work.js
export async function mark(job, { letters }) {
  const { doc } = job, found = [];
  for (let i = 0; i < doc.size; i++) {
    if (job.due) await job.turn(i / doc.size);      // progress, a turn for others, and the stop
    if (doc.raw(i).includes(letters)) found.push(i);
  }
  job.mark({ changed: found });
  return { size: found.length };
}
```

- Ask `job.due` in every loop that can be long. `turn` throws when the work has to end. Let it.
- `job.doc` reads the document by the number of a value: `type`, `raw`, `text`, `key`, `path`, `parent`, `next`, `members`. `raw` is as written. Do not turn a number into a JavaScript number unless nothing depends on it.
- `job.mark({ added, removed, changed, attention })` colours values on the map and in the overview, each with a sign. A card shows when something is marked in a folded branch below it. The marks go when the tool closes or the document changes. Pictures (PNG) have them, drawings (SVG) do not.
- `job.engine` is the core, `job.blood('quote')` a package of `parts/`, `job.bytes(part)` the bytes of a part, `job.script(part, name)` a plain script by others and the global name it makes. A module of theirs has to be turned into such a script first.
- Give results over with `job.move(bytes)` when they are large. `job.tell(data)` sends something before the end, to `heard` of `panel.work`.
- Views of the memory of the core are good until the next call or turn. Copy what you keep.
- In a page on disk, the worker of Safari cannot read a Blob or a blob address it made itself. Send blobs to the page.
- Code by others that cannot pause goes into `alone.js` of your folder: `await job.alone('formats/yaml/alone.js', 'read', args, [buffers])` runs its `read(args, move)` in a worker of its own, which ends when the job is stopped. It has no document and no core. It may import a module from `third_party/<name>/`; the build then asks for the licence. See `web/formats/yaml/`.
- When `alone.js` has to keep something between two questions, the panel starts it itself: `const own = app.work.own('tools/jq/alone.js')`, then `await own.ask('run', args, [buffers])`, one question at a time, and `own.end()`, also in `close`. It gets the bytes of other parts from the page, such as `app.parts.bytes('third_party/jq/jq.wasm')`. See `web/tools/jq/`.
- Calls into WebAssembly by others go through `job.outside(() => …)`. Otherwise a fault there looks like a fault of the core, which is then restarted.

## A format

```js
// web/formats/lines.js
export const format = {
  id: 'lines', name: 'Lines of text', ends: ['lines'], save: 'Lines',
  fits: (head, whole) => (head.startsWith('#lines') ? 1 : 0),
  options: [{ id: 'skip', label: 'Leave out empty lines', value: false }],
};
```

The ending of the name decides. When it says nothing (`.txt`, pasted text), `fits` gives a number from 0 to 1 for the first 16 KB. From 0.5 on it counts, and 0.9 when the text starts like JSON. This runs in the page, so it has to be quick for any text: no expression with a star over a group that can be divided in several ways. `core/formats.spec.js` tries all formats with such texts. `save` is its name in the Save menu. Leave it out when the format can only be read. `options` appear in the note about the file; with `choices: [[value, label], …]` an option is a list, `about` explains it in a line, and one without a `label` is not shown. `saving` lists options in the same way for a window that opens when a person saves in this format. The save key opens it only when there are notes.

```js
// web/formats/lines/work.js
export async function read(job, { data, name, options }) { return { json: bytes, notes: ['3 empty lines were left out.'] }; }
export async function write(job, { name, options }) { return { blob, notes: ['The keys of 2 objects are left out.'] }; }
```

`read` answers JSON as bytes. The page then says what the file was and that the map shows it as JSON. When a file cannot be read, throw `unreadable(message, bytes, at)` of `web/doc.js`, and the page shows the line. `error.fault.instead = { label, options }` adds a button that reads the file again with other options. `write` reads `job.doc`. Its notes say what the format cannot hold, and the person sees them before anything is saved, below a `title` if you give one. With `saving` options it also gets `saving`, and may answer `hide` (options that mean nothing for this document), `choices` and `now` (lists and values that depend on it), `head` (the first lines, to look at) and `end` (the ending of the name). `read` may answer `saving` too: the values with which this file goes back as it was. `marked` tells `read` that there was a byte order mark, which is already gone from `data`. UTF-16 has become UTF-8 before, and the page says that by itself. `web/formats/csv/` uses all of this.

`read` may also answer `kept`, which `write` gets back as `kept` when the document is saved in the format it came in, and `without`, the ids of options that change nothing for this file, so that they are not shown. With `source: true` in its description, `write` gets the bytes of the file as `source` instead, for a format that changes only what a person has changed, see `web/formats/xml/`.

`native: true` is for a format that the core reads by itself, as it does JSON Lines. There is no `read` then, and saving gives the text of the core. There is one such format, and `web/app.js` knows it as `native`.

In a JSON Lines document (where `job.doc.lines` is true), value 0 is a list without brackets in the text. `doc.raw(0)` gives it as a JSON list. Do not cut it out of the source by its start and end. Lines that cannot be read are no values. When such a document is written in another format, the page adds a note about them by itself.

## A view

```js
// web/views/outline.js
export const view = { id: 'outline', title: 'Outline', place: 10 };
// web/views/outline/view.js
export async function open(stage, app, kit) { return { select(now, show) {}, changed(how) {}, focus() {}, close() {} }; }
```

With the first view the switch appears, and `V` goes to the next one. `stage` covers the map, below the details of the selected value. `select` gets the selected value or null, also once at the start. Select with `app.show(value)`, and the other views follow. The map comes back to the selected value.

What a view may also have:

- `signs()` runs when a search has come further or a tool has marked values. `changed(how)` is for changes of the document. Values may have other numbers then.
- `rect(value)` says where a value is, in pixels of the map, or null. With it, `app.edit(value)` opens the field for a simple value there. Undo is that of the map.
- `key(event)` gets keys when nothing has the focus, and answers whether it used them. `level(depth)` makes the entries of Arrange and the keys 1, 2 and 9 work.

`app.select(value)` selects without moving the map, for a value that is in sight already. `app.view(id)` goes to another view, or to `map`. `app.on('found', …)` and `app.on('marks', …)` tell others what `signs` tells the view.

`kit` is `web/stage/stage.js`: `Field` for rows of one height, of which only those in sight are made, `chooser` to tell answers to your own selections from those of others, `flags`, `tint` and `signs` for what `atlas_views_signs` answers, and `menu`. See the tree in `web/views/tree/`, which is the smaller one. Give a view that shows an older version of the document while the source is broken `{ doc: false }` in `work.start`.

## Blood

New exported functions are `atlas_<id>_*` in `core/<id>_calls.blood`, with the rest in `core/<id>.blood`, both in a namespace of their own such as `atlas.<id>`. Add the methods for JavaScript in your `work.js` with `job.engine.x`, `give` and `take`, so that `web/engine.js` stays as it is. Everybody loads the core at the start, so keep it small. Long work goes in steps with a budget, as in `atlas_read_on`.

A package in `parts/` has symbols `<id>_*` and may use the core as a library, see `examples/parts/quote`. It takes about 7 KB in the page and more. `Built small.` in the first comment of `package.blood` makes it smaller and a little slower. The compiler finds no exports in a package that lies below a folder named `tests`. Loops over several columns at once become large: one simple loop for each column is far smaller.

## Tests

`import { test, expect } from './app.js'`, or from `./phone.js` for a phone with fingers. `checkTargets` there looks for buttons that are too small or covered. A test with `@everywhere` in its title runs in Firefox and WebKit too; the others run in Chromium. The report lists each file by itself, so two features can use the same titles.

```sh
cd tests/e2e && node node_modules/@playwright/test/cli.js test --project=chromium --workers=2 ui/<id>.spec.js
```

`run.sh` and `smoke.mjs` rewrite `docs/test-report.md` and `docs/screenshots`. On a branch, put them back before you commit, or every branch changes them.

## A program around the page

An editor can show the page as a part of itself. Its own script inside the page calls `atlas.host({ title, changed, save })`, see `web/host.js`. The page listens to no messages from other windows, so other websites and frames cannot get there.
