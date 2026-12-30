# Working on JSONGlide

How to build and test it, where things are in the code, and what may look like a bug but is not. What it does is in the [README](../README.md).

## Start

`sh scripts/setup.sh`, `sh scripts/build.sh`, then open `dist/index.html`. After a change in `core/` or `web/`, run `build.sh` again. No server is needed.

## Scripts

| Script | What it does |
|---|---|
| `tests/e2e/run.sh` | Everything: build, `check.sh`, `compare.mjs`, 439 Playwright tests, 7 of them only with the compilers named in `core/types-compilers.spec.js`. Writes `docs/test-report.md` |
| `scripts/check.sh` | 62 tests in Blood, type check, lint |
| `scripts/sizes.mjs [file] [limit in KB]` | What each part of the page weighs, after a build |
| `scripts/smoke.mjs` | 34 checks in Chrome with key and mouse events sent by its debugger, including a forced core stop and a lost graphics context. Rewrites `docs/screenshots` |
| `scripts/compare.mjs [rounds] [seed]` | Random documents against `JSON.parse`, plus paths, edits and undo |
| `bench/setup.sh`, `bench/run.sh` | The comparison with JSON Crack. Raw results in `bench/results`, report in `docs/benchmarks.md` |
| `scripts/measure.mjs [products...]` | Opening time, frames a second, search time. Needs a quiet machine. Prints how many boxes were on screen and stops if the view was empty |

`scripts/browser.mjs` starts Chrome with its own empty profile in `build/` and closes it at the end. You can import it for your own checks. `click`, `press`, `write`, `shot` and `sample` are there.

In the page, `atlas` is a handle for tests: `atlas.open(text, name)` opens text, `atlas.shop(products)` makes a large test document, `atlas.trial` records real frames. `measure.mjs` shows how to use them.

## Where things are

- `core/json.blood` parser, `cards.blood` layout, `motion.blood` springs, `camera.blood` view and flights, `index.blood` what is visible, `scene.blood` what gets drawn, `find.blood` search and paths, `state.blood` folding, selection, edits and undo, `source.blood` rows and colours of the source, `svg.blood` export, `wasm.blood` the functions JavaScript can call.
- `web/worker.js` owns the core and the canvas. `web/app.js` owns the page. They only exchange messages.
- `web/tools.js`, `formats.js`, `views.js` are the places for tools, file formats and views, `web/panel/` the panel of tools, `jobs.js` (worker) and `work.js` (page) their long work, `doc.js` how they read the document, `parts.js` how packed pieces are unpacked, `core/marks.blood` the marks on the map, `host.js` the handle for a program around the page. See [extending.md](extending.md). Without any tool, format or view the page shows nothing of this.
- `web/formats/csv.js` recognises CSV, `csv/read.js` and `csv/write.js` do the work, `csv/cells.js` says what is a number. Both go over the data twice: first for the columns, then for the cells. `read` keeps the columns of the file for `write` (`kept`), because the JSON may not have all of them any more, see `restore`. It is JavaScript and not Blood: reading needs only the bytes of the file, before there is a document, and a WebAssembly package would hold one more copy of a large file.
- Tree and table: `core/tree.blood` keeps which branches are open and finds any row in a short walk, `table.blood` reads, sorts and filters in steps, `views.blood` makes the short texts and the flags of a value, `views_calls.blood` is for JavaScript. They keep numbers of values, never text. `State.version` changes when values may have other numbers, and whoever still asks with old ones gets -1. `web/stage/stage.js` is what both share in the page: `Field` makes only the rows in sight. `web/views/tree/` and `web/views/table/` are the views. The details stand beside a view or below it, see `dock` in `web/views.js`, and the field for editing is the one of the map, put where the view says (`rect`).
- JSON Lines: `core/lines.blood` reads the lines, `lines_calls.blood` has what the tool needs, `web/formats/json-lines.js` and `web/tools/lines.js` are the page's side. The text in the core stays the file as it is. Value 0 is a list that has no brackets in the text, and each good line is one of its members, so nothing is converted and saving needs no second text. `State.how` says whether a text is read as JSON, as lines, or as what it turns out to be.
- `web/formats/yaml/alone.js` turns YAML into JSON in a worker of its own: a first pass finds ends and aliases, a second one writes. `work.js` next to it writes YAML. The parser is `third_party/js-yaml/parser.js`, made by `cut.mjs` there. For a newer js-yaml, change the version in `cut.mjs`, run it, and run `core/yaml.spec.js`.
- `web/formats/xml/parse.js` notes what stands where in an XML file, `walk.js` goes over that in the order of the JSON and has the rules at its top, and `write.js` writes. For saving, the file is read once more and compared with the document (`Same`): if both are built alike, only the values that differ are exchanged in the bytes of the file, otherwise `anew` writes it. `names.js` turns keys into names and back. It is JavaScript because reading needs only the bytes, before there is a document.
- Comparing: `parts/compare` is a Blood package of its own. `side.blood` reads a document and gives every branch a number that is the same for equal branches, `align.blood` lines up two lists, `merge.blood` writes one document with everything of both and the list of differences, `patch.blood` writes the patch and proves it. `web/tools/compare/` is the page's side. The one document of both is shown on a second core (`show` in `worker.js`, `web/guest.js`), and the core with the open document waits unchanged. `core/compare.blood` gives list items the place they have in their own file and lets the cards slide from one map to the other.
- `web/tools/odd-ones/` is "Check the data": `gather.js` gives values that mean the same one place (`$.users[*].email`) and counts, `rules.js` decides what is odd and writes the sentences, `forms.js` knows dates, addresses, spelling and what JavaScript does to numbers. It is JavaScript in the worker, not Blood: most of it is rules and words, and it costs nobody anything who does not use it. How many may differ is `few` and `fewer` in `gather.js`. After a change there, run it over real files and read what it says: a new false alarm is worse than a missed finding.
- `web/tools/schema/` is "JSON Schema". `book.js` knows where each part of a schema is, what refers to what and what each keyword asks for; `check.js` goes through the document; `words.js` has the sentences; `pattern.js` runs regular expressions that the browser could hang on; `formats.js` the values of `format`; `make.js` writes a schema from the shapes of "Make types". No code is generated. The functions with a star in `check.js` hand the next function to `drive`, which keeps the stack itself: so a document may be as deep as it likes, and there is a turn for others in the middle of anything. An answer is OK, BAD or UNSURE, and only BAD is told as a fault. `third_party/json-schema/` holds the schemas of the drafts. After a change run `core/schema.spec.js`, which has the official test suite.
- `web/tools/types/` is "Make types": `shapes.js` reads the document into places and shapes and joins those that belong together, `write.js` writes the four languages, `names.js` makes names. Places and shapes that were joined point to the one that stayed, so go through `at`. Reading takes one pass in the worker, in JavaScript: it is short against the time to open the file, so it is not in Blood. After a change in `write.js`, run `core/types-compilers.spec.js` with the compilers, see [the note](../tests/e2e/notes/types.md).
- `web/tools/jq/` is "Filter with jq". `alone.js` runs in a worker that the panel starts with `app.work.own` and keeps, because reading the document into jq takes longer than most filters. Stopping a filter ends that worker, and the next filter starts a new one. `work.js` hands the document over in pieces and makes the examples, `jq.js` is all that touches the WebAssembly file, `hints.js` has the hints. `third_party/jq/build.sh` makes that file from the pinned release of jq and `glue.c`, with the C library in the archive that `setup.sh` fetched; the same input gives the same bytes. For a newer jq, change the version and its SHA-256 there, build, and run `core/jq.spec.js`. Two things in it are not obvious: `sbrk` in `glue.c` asks for memory in growing steps, as reading was quadratic without that, and `ranges.mjs` stores the tables of Unicode in a form that packs better.
- `web/style.css` has the rules for small screens and for fingers at its end. `app.js` uses the same conditions (`compact`, `narrow`, `finger`). From 640 pixels down the tools of a search have a row of their own. With fingers, Open and Save are in the menu below 740 pixels. The menu of small screens copies its Save and Arrange pages from the menus of the bar.
- What stands in an open field is stored by `putEdit` in `web/app.js` before anything else takes its place: a click elsewhere, another selection, a view, a tool or a file. `mayGo` asks about changes before another document opens. Use both for every new way to leave a value or the document.
- `THIRD-PARTY-NOTICES.md` has a part that the build puts into the page. If the core starts to use more of the Blood library, compare it with the notices in `.toolchain/blood`.

The names `atlas`, `ATLAS` and `atlas_*` in the code are from the working name, JSON Atlas. They are internal and stay.

## Wanted behaviour that may look like a bug

- A pinch on the bars does nothing. On the source and on pages of text it enlarges the page itself. While the page is enlarged, a pinch on the map changes the page and not the map, so there is always a way back.
- The frame around the map appears only when a key was used last.
- The overview is hidden while the whole map is in view.
- While a tool shows a map of its own, such as two compared files, the source panel is closed and nothing can be edited. Saving as JSON still saves the open document.
- In a comparison two items can have the same path: the one that was removed and the one that took its place.
- Equal branches are found by 64-bit numbers with a new random start in each session. Two different branches with the same number are possible in theory.
- A tap on a phone moves the map a moment later, when the details would cover what was tapped.
- A byte order mark at the start is accepted. `JSON.parse` refuses it.
- Above 400,000 cards, folding jumps without animation.
- Above 200 KB the source is for reading only. The same goes for a file with a lone carriage return as a line end.
- A list of simple values is a card of its own.
- A whole-map PNG is limited to 12,000 pixels a side and 90 million pixels.
- An SVG above 20,000 cards is refused with a message.
- A CSV file with one row alone shows it as values, not as names, so that nothing is swallowed.
- In CSV a number in quotes is a text, unless everything in the file has quotes. Written CSV puts quotes around texts such as `12` for the same reason.
- A CSV file goes back with the columns it had. A column that no row has a value in stays, and one that every row had and that was taken out of all of them goes.
- A CSV file that is saved again with the save key says only what is newly lost. What was so in the file, such as short rows, is no news.
- While the text is broken, the map shows the last valid version, but saving as JSON saves the text as you typed it.
- JSON Lines with more than 1,000 items are shown in groups of 100, 10,000 and 1,000,000. A group is a card without a value: it cannot be selected and does not count as a level.
- A file called `.jsonl` that holds one indented JSON document is opened as JSON.
- A line that breaks while you type stops the map like broken JSON does. Lines that were broken when the file was opened do not.
- JSON Lines with a broken line that is not UTF-8 can be read but not typed in, so that its bytes stay.
- YAML is read by version 1.2: `yes`, `no` and dates are text, `0644` is 644. The page says so when it matters.
- Repeated keys in YAML are kept, although YAML does not allow them.
- A YAML file with comments asks before each save, because the comments are not in the new file.
- XML that uses a prefix it never declares is read, with a word about it in the note. Browsers refuse such a file.
- What a document type says about elements and attributes is skipped without a check, and its values for missing attributes are not filled in.
- `<a>` with a line break and spaces alone in it is empty. With `xml:space="preserve"`, or with spaces alone, it is text.
- A date in a property list is text on the map. If the list is written anew, it is a date again only when no other text of the file looks like one. Data is then written as text, and the page says so.
- Saving again under the same name is up to the browser: it may write over the file or add a number.
- An emoji in a key becomes a code in XML, such as `_x0001F600_`, although XML allows it now. Firefox and Python refuse it.
- In a JSON Schema of draft 7 or older nothing counts beside `$ref`. Other checkers use it all the same. The panel says where that happens.
- `1.0` is a whole number for JSON Schema, but not in draft 4.
- Each of several equal keys is checked by a schema. For `minProperties` and `maxProperties` they count once.
- "Check the data" says nothing when more than a few percent differ: then it is a choice and not a slip. In descriptions of an API it skips samples (`example`, `enum`, `default`), which hold anything.
- It goes on when another file is opened, and starts again there. After an edit on the map its list stays, after typing it goes.
- "Make types" starts again with the whole document when another file opens. After an edit it waits for "Run again".
- "Picture of this part of the map" is off while another view is in front of the map.
- "Make types" writes `-0` as a number with a point, because serde does. An object with more than 1,000 keys is always a dictionary, and after 300,000 different places the rest is left open. The last two are said.
- In the table, a row stays where it is when an edit would sort or filter it elsewhere. A line above the rows offers to do it again.
- Rows are never higher together than 4,000,000 pixels. Above that the scroll bar is only a rough scale: small movements are exact, large ones go by their share, and the bar is put right when it rests.
- The numbers in the first column of a table are those of the map, so they start at 0, or are the lines of JSON Lines.
- The map is not drawn while a view is in front of it.
- In a line of 3,000 letters and more, the source colours only what is near the part in view.
- jq starts anew after a filter was stopped or ran out of memory, so the next filter waits until the document is read again.
- jq gives `1E+5` for `1e5`, rounds long numbers when it calculates, and keeps the last of repeated keys. That is jq and stays so. The panel tells it for the open document.
- A half of a surrogate pair, such as `\ud83d` alone, reaches jq as `U+FFFD`. jq would refuse the whole document otherwise. The panel tells this too.
- jq runs in UTC, and `gamma` is the logarithm of the gamma function, as on Linux.
- A jq filter that is still running gets at least a second. After that it is ended as soon as another filter is wanted.

## Known faults

- Once, a file of 105 MB did not show its tree within 30 seconds. It did not happen again, and the cause is not known.
- Saving as CSV can become slow for objects with thousands of copies of one key.
- JSON with `"@xmlns:p": ""` becomes XML that strict programs refuse, because a prefix cannot stand for nothing.
- The check for repeated keys can become slow for a file made on purpose so that many different keys share a hash. Many equal keys are fine.

## Not tested

- The Safari app. Firefox and WebKit are tested for the main paths, see [test-report.md](test-report.md).
- JSON Schema with a schema of more than 11 MB.
- A screen above 60 Hz.
- YAML in Firefox and WebKit beyond the main path, and saving very large documents as YAML there.
- XML in Firefox and WebKit beyond the main path. Their own parsers were not compared with ours.
- The tree and the table in Firefox and WebKit beyond the main path, and with files above 105 MB.
- jq with files between 114 and 150 MB in the page, and any large file in it on a phone or in Firefox and WebKit.
- The types of "Make types" with older compilers than those in [the note](../tests/e2e/notes/types.md), and Kotlin outside the JVM.
- Real phones, real fingers and a real track pad. Only synthetic events were used.
- Long use of files above 100 MB. Files of 103 MB and 392 MB were opened five times each, see [benchmarks.md](benchmarks.md).
- A real out-of-memory crash. The core stop in the smoke test is forced from outside.
- Screen readers. Labels and a live region are there, but nobody has listened to them.
