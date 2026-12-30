# JSONGlide

> **Beta.** JSONGlide is new and not stable yet. Keep a copy of the files you edit, and please [report what goes wrong](https://github.com/BriyanPatel/jsonglide/issues).

**Fly through huge JSON files.**

JSONGlide turns a JSON file into a map you can move through. It runs in the browser, on computers and phones. It is made for large files: a file with 50,000 cards is on the screen after 0.14 seconds and moves at about 60 frames a second.

The core is written in [Blood](https://blood-lang.org), a new programming language that is still pre-alpha, and compiled to WebAssembly. The rest is plain JavaScript, without packages.

Your file is read inside the tab. The page is not allowed to talk to any server, not even its own.

![The map in the light theme](docs/screenshots/map-light.png)

## Run it

- **In the browser:** [jsonglide.keyframery.com/app/](https://jsonglide.keyframery.com/app/)
- **In the terminal:** `npx jsonglide data.json`, see [npm](npm/README.md)
- **In VS Code:** the extension JSONGlide, see [vscode](vscode/README.md)
- **As a file:** download `index.html` from the [latest release](https://github.com/BriyanPatel/jsonglide/releases) and open it in a browser. It is the whole program in one file. It needs no server and no installation, and does not depend on your system. So far it was tested on macOS only.

### Build it yourself

You need a Mac with Apple silicon, the Xcode command line tools, and Node 22 or newer. The setup downloads about 320 MB and takes 820 MB on the disk.

```sh
sh scripts/setup.sh     # downloads the Blood compiler and a linker into .toolchain, checks their SHA-256
sh scripts/build.sh     # builds dist/index.html
open dist/index.html    # opens it, no server needed
```

`dist/index.html` is one file. You can copy it anywhere.

## What it does

- Open a file, drop it on the page, paste text, or type. Five samples are built in.
- Pan by dragging or with a track pad. Zoom with a pinch or a mouse wheel. Every movement can be interrupted.
- Far away you see regions with names. Closer you see bars. Closer still you can read everything.
- Fold and unfold branches. The rest of the map moves to make room.
- Search keys and values, and step through the results. Type a path such as `$.route[0].name` to go there.
- The source text and the map follow each other in both directions.
- Edit a simple value on the map. Only that value changes in the text. Undo and redo work.
- Type in the source. While the text is broken, the map keeps the last valid version and says what is wrong and where.
- See the same document as an indented tree or as a table, see [below](#tree-and-table).
- Copy a path, a value or a branch.
- Save as JSON, PNG or SVG.
- Open CSV and TSV files, and save a list of objects as CSV, see [below](#csv).
- Open JSON Lines and logs, also with broken lines in them, see [below](#json-lines).
- Open YAML files as a map, and save any document as YAML, see [below](#yaml).
- Open XML, SVG, RSS and property lists as a map, and save them again with only your changes, see [below](#xml).
- Compare two files on one map: what was added, removed and changed, see [below](#comparing-two-files).
- Check the data: find what does not fit in lists of similar things, see [below](#check-the-data).
- Check a document against a JSON Schema, and make a schema from a document, see [below](#json-schema).
- Make types for TypeScript, Go, Rust and Kotlin from the document or a part of it, see [below](#types).
- Run jq filters on the open document, as text or as a map, see [below](#jq).
- Light and dark theme, full keyboard use, and a calm mode when your system asks for less motion.
- On a phone: drag, pinch and double tap. Details and menu come up from the bottom edge and can be pulled away. The source has the whole screen to itself.

<img src="docs/screenshots/phone-map.png" width="260" alt="The map on a phone, with the details of a value"> <img src="docs/screenshots/phone-menu.png" width="260" alt="The menu on a phone">

Press `?` in the page for the list of keys. On a touch screen it is in the menu, together with the gestures.

### Tree and table

The switch beside the name, or `V`, goes from the map to a tree and to a table. All three show the same document: the selected value, search results, the marks of a tool, edits and undo are the same everywhere. "Map" in the details goes to the value on the map. In a tree or a table the details can be put away with the button at the bottom right.

- **Tree:** the arrow keys move, open and close, `Shift` with a click or with `Space` opens or closes a branch with all that is in it. A closed branch says in a few words what it holds, and shows when a search result or a mark is inside.
- **Table:** a list of objects, or an object of similar objects, with a column for each key. The name at the top left lists the tables that the document has, and the table follows when you select something in another one. A nested value is shown short. `Enter` or a double click opens it as a table of its own, and `Backspace` goes back.
- A click on the name of a column sorts by it, its arrow has the rest. Numbers are compared exactly, however many digits they have. Unlike things have a fixed order: numbers, text, false, true, null, then lists and objects by their size. Rows without a value come last both ways.
- The filter keeps the rows that contain a text. In one column it also takes `> 10`, `<= 2.5`, `= null` or `!= "x"`. Sorting and filtering change only what you see, never the document.
- A key that an object has twice gets a second column, marked "again".

Text is sorted without regard to case and accents, letter by letter, not by the rules of a language. A table has at most 16,384 columns; it says how many values that leaves out.

### JSON Lines

Files with one JSON value on each line (`.jsonl`, `.ndjson`, logs) open as a list, also when the name says `.json` and only the content shows it. Each line is an item and has its line number. Search, paths and editing work as usual.

- Lines that cannot be read do not stop the rest. Press `L` for the list of them, with line number and reason, and to go to a line by its number.
- A file with more than 1,000 items opens in groups of lines. A click on a group opens or closes it.
- Saving gives the file back byte for byte, broken and blank lines too, apart from the values you edited. The Save menu turns JSON Lines into a JSON list and a JSON list into JSON Lines.

### Comparing two files

Press `D`, or drop a second file on the right half of a map. Both files become one map: added branches are green with a plus, removed ones red with a minus, changed values violet with a dot. The panel counts the three kinds and lists every difference, `N` and `P` fly from one to the next, and the old and the new value stand side by side. Old and new can be swapped.

- Items of a list are matched by an `id`, `_id`, `uuid`, `key` or `name` when each item has one of its own, or by a key you pick. Otherwise they are lined up so that one inserted item is one addition. You can also ask for the order only. An item that only moved is counted in a note, not as a change.
- The order of keys in an object does not count. Repeated keys are compared copy by copy.
- `1.0` and `1` are the same number unless you say that the writing counts. Numbers are compared digit by digit, never as JavaScript numbers.
- Of a long text the list and the panel show the part where the two differ.
- The result can be saved as a report, one HTML file without scripts, and as a JSON Patch (RFC 6902). Before a patch is saved it is read anew and applied to the old file, and it is saved only if that gives the new one.

Two files can have 200 MB together. Tried with two of 50 MB. A report lists the first 5,000 differences, a patch has all of them. JSON Patch cannot name one of two equal keys, so an object where they differ is replaced as a whole, and the page says so. A patch leaves numbers alone that are only written differently, unless the writing counts.

### It does not change your data

Numbers are never turned into JavaScript numbers, so `12345678901234567890` and `1.500` stay as written. Repeated keys are all kept and marked. Escapes, half surrogate pairs and white space stay as they are. Saving gives back the same bytes, apart from the values you edited. One exception: a UTF-16 file is saved as UTF-8. A value you were typing when you went on elsewhere is stored too. If it cannot be stored, its field stays open and says why. `Escape` leaves the value as it was.

### CSV

A `.csv` or `.tsv` file opens as a list of objects, one for each row. The separator, quotes, line ends inside quotes, a byte order mark and a first row of names are recognised. Click "CSV as JSON" beside the name of the file to read what was found and to change it. Rows that are too short or too long are kept and told with their line. Names that are empty or used twice get a new name on the map, and the page says which. When you save the file again, it has its own names, columns and order, also a column that was empty in every row.

A column becomes numbers only when every filled cell in it is a number that no program would change. Leading zeros, plus signs, more than 15 digits, `1e5` and dates stay text. You can also have everything as text, or every number as it is written.

To save a list as CSV, choose "CSV file" in the Save menu. It shows the first lines, says what CSV cannot hold, and lets you choose: which list, the separator, nested values as columns such as `address.city` or as JSON text, and how `null` is written. A missing value is always an empty cell, and an empty text is `""`. Cells that a spreadsheet would run as a formula are counted, and can get an apostrophe in front.

### Check the data

`O`, or "Check the data" in the Tools menu, looks through all lists of similar things and says what does not fit, for example "`price` is text in 2 of 50,000 `users`, a number in the others" or "3 of 50,000 `users` have no `email`". It looks for missing and misspelled keys, other types, null and empty values, repeated ids, numbers and dates far from the others, dates, addresses and codes in another form, impossible dates, repeated keys, and numbers that JavaScript would change. Every count is exact. A click goes to the place, and all places are marked on the map.

It says only what is unusual, and it cannot know what is wrong. It compares 8 or more things of a kind, and stays silent when many differ, or when a value such as `"type": "group"` explains the difference. We ran it on 1,357 public JSON files, 816 of them small ones of a single project: it had something to say about 45, and all 76 sentences were true, though some of the differences are surely meant.

### Types

`G`, or "Make types" in the Tools menu, writes types for TypeScript, Go, Rust (serde) and Kotlin (kotlinx.serialization), from the whole document or from the value you select. All items of a list count, so a field that some of them lack is optional.

- Objects with many similar keys, such as ids or days, become a dictionary. You can turn that off. A tree becomes one type that holds itself, and a shape that comes up in several places is written once.
- Keys that are no names in a language are renamed, with a tag or an annotation that keeps the JSON name.
- Numbers of more than 64 bits get a type that keeps every digit. In TypeScript a remark marks the numbers that `JSON.parse` would round. Dates stay text, with a remark.
- What a language cannot hold is said above the code: mixed values, or keys such as `"a,b"`, which Go cannot name.

The types describe the document you have. A field that is always there may still be missing in the next file.

### YAML

`.yaml` and `.yml` files open as a map, which shows them as JSON. The page says what JSON has no place for: comments and tags are left out, aliases (`*name`) and merge keys (`<<`) are filled in, and keys that are not text become text. Several documents in one file are shown as a list and saved as several documents again.

Words and numbers are read by YAML 1.2, so `no` and `2001-12-14` are text. `1.500` and `12345678901234567890` stay as written. What JSON writes in another way keeps its value: `0x1F` becomes `31`. A broken file shows the line and the reason, and a file whose aliases would make it grow without end is refused.

Any document can be saved as YAML. Before something would be lost, the page says what. Texts that some program could take for a number, a date or a yes are put in quotes.

The parser is that of [js-yaml](https://github.com/nodeca/js-yaml) 5.6.2 (MIT). It decides all 402 cases of the official [YAML test suite](https://github.com/yaml/yaml-test-suite) as the suite does. It runs in a worker of its own, so the map can be used meanwhile.

### JSON Schema

`K`, or "JSON Schema" in the Tools menu, checks the open document against a schema that you open, drop or paste, as JSON or YAML. Each fault is a plain sentence with its path, such as "`$.items[3].price` must be a number, but is the text "12.50"". A click goes there, and the places are marked on the map. After an edit it is checked again. The number of faults is exact; up to 2,000 places of each rule and 10,000 in all are listed.

- Drafts 2020-12, 2019-09, 7, 6 and 4. A schema that does not name its draft is read by the words it uses, and you can choose another draft.
- Nothing is fetched. When a schema refers to others, the page lists them, and you can open their files. What depends on a missing one is called undecided, not a fault. The schemas of the five drafts themselves are in the page, so a schema can be checked too.
- Numbers are compared as they are written, `12345678901234567891` is more than `12345678901234567890`.
- A pattern that would take forever does not stop the page. If it cannot be decided in time, the page says so.
- The other half makes a schema (draft 2020-12) from the document: what all items of a list have in common, trees, dictionaries, dates, e-mail and web addresses. It accepts the document it was made from.

We ran the official [JSON Schema Test Suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite) of 30 December 2026. Tests with other schemas get these as files, as you would open them.

| Draft | Required | Formats | Optional |
|---|---|---|---|
| 2020-12 | 1,402 of 1,402 | 823 of 823 | 211 of 211 |
| 2019-09 | 1,372 of 1,372 | 811 of 811 | 192 of 192 |
| 7 | 1,036 of 1,036 | 743 of 743 | 153 of 157 |
| 6 | 942 of 942 | 364 of 364 | 117 of 117 |
| 4 | 723 of 723 | 247 of 247 | 112 of 112 |

The four that fail want the inside of a text to be checked (`contentMediaType` and `contentEncoding`), which JSONGlide does not do.

### XML

`.xml` files open as a map, and so do their relatives such as `.svg`, `.rss`, `.plist`, `.xsd` and `.gpx`. The map shows them as JSON, by these rules:

| XML | JSON |
|---|---|
| `<a>x</a>`, `<a/>` | `"a": "x"`, `"a": ""` |
| `<a id="1">x</a>` | `"a": { "@id": "1", "#text": "x" }` |
| `<a><b>1</b><b>2</b><c/></a>` | `"a": { "b": ["1", "2"], "c": "" }` |
| `<a>One <b>two</b></a>` | `"a": { "#content": ["One ", { "b": "two" }] }` |
| `<b/><c/><b/>` | `"#content": [{ "b": "" }, { "c": "" }, { "b": "" }]`, because the order counts |
| `<!-- x -->`, `<?go x?>` | `"#comment": " x "`, `"?go": "x"`, when you ask for them |

All values are text, as they are written. Prefixes and `xmlns` stay as they stand. White space that only lays out the file is left out. An element that stands once is a value and not a list, so look at more than one record before you rely on it. A property list is shown as the values it holds, with its numbers, dates and lists. You can switch that off.

If you change only values, saving changes only these. Comments, line ends, CDATA sections, entities and the document type stay as they are. If you change more than values, the elements are written anew in the same indentation, and the page says what gets lost, which can be comments. A file in another encoding is saved as UTF-8.

Any JSON document can be saved as XML. Lists become repeated elements. What XML cannot say is told before: numbers become text, empty lists disappear, a list with one entry looks like a single value, and a key such as `first name` becomes `first_x0020_name`, as .NET writes it. So does an emoji in a key, which many programs refuse in a name.

The parser is our own and strict: a broken file shows the line and the reason. It never follows a reference out of the file, and refuses entities that would make a file grow without end. Entities that stand for tags are not supported. The largest file it takes is 250 MB, or less when it becomes more than 400 MB of JSON.

### jq

`J`, or "Filter with jq" in the Tools menu, runs a [jq](https://jqlang.org) filter on the open document while you type. This is the real jq 1.8.2, compiled to WebAssembly. It runs in a worker of its own inside the page, so a filter that never ends can be stopped, and the map can be used meanwhile.

- The examples are made from your document. The arrow keys bring back filters you used before.
- The result is text that you can copy or save. "Show as a map" draws it, and the map then follows the filter. `-r` and `-c` are there, and for JSON Lines `-s` and `-n`.
- "Open as a document" puts the result in the place of the open document, and asks first when that has changes which are not saved.
- Mistakes are told in the words of jq, often with a hint below. Of a message with more than 2,000 letters the start is shown.
- Numbers keep their digits as long as a filter only passes them on: `12345678901234567890` and `1.500` stay. jq itself rounds to about 17 digits when it calculates, writes `1e5` as `1E+5`, and keeps only the last of repeated keys. The page says so when the document has such places.
- Times are in UTC, because the page does not tell jq where you are. Modules, `input_filename` and the variables of your system do not exist here.

jq needs its own copy of the document, about 12 times the size of the file for ordinary data. So files over 150 MB are refused, or over 40 MB on phones and tablets. A file with very many tiny objects can need far more, and then the page says that the memory was not enough.

We compared 179 filters with jq 1.8.2 built for the Mac. 176 gave the same results and the same errors. The other three ask for a file name, a line number, or `gamma`, which means different things on different systems. jq 1.7.1, which comes with macOS, differs in a few places, mostly in the wording of errors.

## What does not work yet

- Files over 200 KB can be read in the source panel but not typed in. Values can still be edited on the map.
- A new key or list item cannot be added on the map. Use the source text for that.
- Maps with more than 400,000 cards fold without animation.
- On maps of 50,000 cards and more, dragging the whole map is a little uneven: about one screen beat in 14 has no new picture.
- An SVG can hold 20,000 cards. A PNG of a very large map is scaled down until it fits in a picture the browser can make, so its text cannot be read.
- Files over 400 MB are refused. The largest file tried is 392 MB, with 3.8 million cards. It took 2.6 GB of memory.
- The source panel obeys hidden characters that turn the direction of text, so a line that holds them can read differently from what it says. The map shows a mark in their place.
- XML: documents with more than 5,000 levels can be saved as XML, but not read again. The page says so.
- CSV: more than 16,384 columns are refused, as is a file that becomes more than 400 MB of JSON, because the names are repeated in each row. A file that is not UTF-8 or UTF-16 is read as Windows-1252. Numbers with a decimal comma stay text.
- In JSON Lines, search does not look into broken lines, and "Indent the source" is off, because a value has to stay on its line. JSON Lines typed or pasted into the source of an empty page are read as JSON; paste them on the page instead.
- Only JSON Lines are shown in groups. A long list in ordinary JSON is not.
- YAML files over 100 MB or with more than 700 levels are refused. Comments, anchors and tags of a YAML file are not kept.
- jq: documents with more than about 2,000 levels may be refused, and files over 150 MB are.
- JSON Schema: what a text holds (`contentMediaType`, `contentEncoding`) is not checked, and drafts 3 and older are read as if they were newer. Schemas over 20 MB are refused.
- Tested on macOS only: in Chromium in depth, in Firefox and in WebKit (the engine of Safari) for the main paths. Phone sizes and touch are tested in Chromium and WebKit on a computer. The Safari app, real phones, their keyboards and real fingers have not been tried.
- The page needs WebGL 2 in a worker. On an iPhone or iPad that means iOS 17 or newer. Without it, the page says so.
- The build scripts support Macs with Apple silicon only. The built page does not depend on the system.

## Numbers

These numbers were measured with the build of the morning of 30 December 2026, which read only JSON. The formats and tools were added after that.

Measured on 30 December 2026 on an Apple M5 with 16 GB, macOS 27.2 and Google Chrome 159, in a normal window of 1440 by 900 points at double resolution. Each number is the median of five runs, each in a new browser. JSON Crack was built from its source at commit `bf642ce`. It refuses more than 1,200 nodes as it comes, so for the larger files its limit was raised.

<!-- table readme -->
| File | Nodes | JSONGlide: map complete | JSON Crack: map complete | JSONGlide: frames a second, whole map | JSON Crack: frames a second, whole map | JSONGlide: memory | JSON Crack: memory |
|---|---|---|---|---|---|---|---|
| cars | 407 | 39 ms | 956 ms | 60 | 30 | 437 MB | 836 MB |
| shop-1000 | 1,000 | 123 ms | 4.7 s | 60 | 21 | 520 MB | 954 MB |
| shop-1500 | 1,500 | 123 ms | 9.0 s | 60 | 13 | 527 MB | 1270 MB |
| shop-10000 | 10,000 | 123 ms | tab crashed | 60 | no map | 565 MB | no map |
| shop-50000 | 50,000 | 140 ms | tab crashed | 60 | no map | 632 MB | no map |
| shop-100000 | 100,000 | 157 ms | not open after 60 s | 60 | no map | 690 MB | no map |
| github-api | 121,911 | 223 ms | not open after 60 s | 60 | no map | 638 MB | no map |
<!-- end -->

"Map complete" runs from dropping the file until every card and word of the map is really on the screen. The map of JSONGlide can be used then, but its opening movement goes on until about 0.3 seconds after the drop. For JSON Crack the time ends with a still picture. JSON Crack waits 0.4 seconds of this on purpose. The frames a second are the average of zooming and panning. The screen was limited to 60. shop files are generated, cars and github-api are real public files. The memory is that of the whole browser.

What to keep in mind:

- **Where there is no win:** up to 1,000 nodes, both move equally smoothly at reading size. JSONGlide uses more graphics memory on most files, and adds more memory for a very small file. JSON Crack has a full text editor and more formats.
- **The largest file:** JSONGlide opened 392 MB with 3.8 million cards in 1.5 seconds. JSON Crack with a raised limit opened 1,580 nodes of the generated kind and 2,500 of a simpler real file, and failed at 1,600 (four times of five) and 2,700.
- **Download:** 873 KB for the current build of JSONGlide with all its formats and tools, and 2.4 MB for JSON Crack, both compressed with brotli. The file on disk has 1.7 MB. The build that was measured here had 269 KB, because it read only JSON.
- **Search:** 0.16 seconds against 0.37 to 0.45. Most of the difference is a shorter wait after typing.
- **Does the language matter?** Only for large files. Mostly it is the design that makes the difference. The same reading and layout in plain JavaScript would add 35 ms at most to the times in the table, so it would also win. Blood does these steps 1.8 to 2.5 times as fast as an exact copy in JavaScript for files of 10,000 cards and more, and 1.4 to 1.8 times as fast as simple JavaScript. For small files simple JavaScript is just as fast.

All tables, the method, the failed runs and the limits are in [docs/benchmarks.md](docs/benchmarks.md).

`node scripts/compare.mjs` checks the parser against the `JSON.parse` of Node with random documents, valid and damaged. In the last test run 20,000 documents gave the same verdict and the same values. There is one wanted difference: a byte order mark at the start of a file is accepted.

## How it is made

| Part | Language | Lines |
|---|---|---|
| Parser, map layout, animation, camera, what is visible, search, paths, editing, undo, SVG, JSON Lines, tree and table, comparing | Blood | 8,200 |
| Tests of these | Blood | 1,100 |
| Drawing with WebGL 2, text, input, panels, file formats, tools | JavaScript | 12,100 |
| Page and style | HTML and CSS | 900 |
| Build, setup, smoke test, measurements | JavaScript and shell | 1,100 |
| End-to-end tests | JavaScript and shell | 7,100 |
| Comparison with JSON Crack, and the JavaScript copy of the core | JavaScript and shell | 1,400 |

These are rounded, and do not count the work of others in `third_party/`. The core becomes one WebAssembly file of 371 KB with no imports. Comparing has one of its own with 107 KB, which is unpacked when it is used. It runs in a Web Worker together with the drawing, so the page itself never waits for it. Each frame, the core writes a list of boxes and words. JavaScript copies that list to the graphics card. The browser draws each word once, so every script and emoji looks as it does elsewhere on your system.

The page and its build install nothing from npm. The page contains three pieces by others beside the fonts, which lie in `third_party/`: jq, the parser of js-yaml and the schemas of JSON Schema. The end-to-end tests use [Playwright](https://github.com/microsoft/playwright) 1.63.0 (Apache-2.0) from npm. Two programs by others are downloaded for building and are not part of the page:

- [Blood](https://github.com/anomalyco/blood) 0.0.26, the compiler and standard library. The compiled standard library parts that are used end up in the WebAssembly file.
- [wasi-sdk](https://github.com/WebAssembly/wasi-sdk) 33, for `clang` and `wasm-ld`.

If the core ever stops, the page starts a new one and offers to save the text with your changes.

### Working on it

```sh
sh tests/e2e/run.sh         # everything: build, Blood tests, comparison, three browsers, report
sh scripts/check.sh         # tests, type check and lint of the Blood code
node scripts/compare.mjs    # random comparison with JSON.parse
node scripts/smoke.mjs      # uses the page in Chrome and takes the screenshots
node scripts/measure.mjs    # a quick look at opening time and frame pacing
sh bench/setup.sh           # gets and builds JSON Crack and the test files for the comparison, about 5 GB
sh bench/run.sh             # the comparison above, about two hours
```

`run.sh` puts Playwright into `tests/e2e/node_modules`. It needs Playwright's browsers and tells you the command if they are missing. The result is in [docs/test-report.md](docs/test-report.md). Where things are in the code, and what may look like a bug but is not, is in [docs/handoff.md](docs/handoff.md). How to add a tool, a file format or a view is in [docs/extending.md](docs/extending.md).

## Credits

- The idea of showing JSON as a graph of cards comes from [JSON Crack](https://github.com/AykutSarac/jsoncrack.com) by Aykut Saraç and others (Apache-2.0). None of its code or artwork is used. It also opens YAML, CSV and XML and runs jq queries, and did so before JSONGlide. Its website has a default limit of 1,200 nodes, which you can change when you host it yourself. Its open issue [234](https://github.com/AykutSarac/jsoncrack.com/issues/234) (a file of 50,000 lines) and issue [599](https://github.com/AykutSarac/jsoncrack.com/issues/599) (a file of 1,513 nodes in the VS Code extension) are why this project looks at large files first.
- The schemas of the drafts of [JSON Schema](https://json-schema.org) by its authors (BSD) are in the page. The tests include the [JSON Schema Test Suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite) by Julian Berman and others (MIT).
- Filters are run by [jq](https://github.com/jqlang/jq) by Stephen Dolan and others (MIT), with [Oniguruma](https://github.com/kkos/oniguruma) by K. Kosako (BSD) for regular expressions.
- YAML is read by the parser of [js-yaml](https://github.com/nodeca/js-yaml) by Vitaly Puzrin and others (MIT).
- The tests include the [YAML test suite](https://github.com/yaml/yaml-test-suite) by Ingy döt Net and others (MIT), and the parsing files of [JSONTestSuite](https://github.com/nst/JSONTestSuite) by Nicolas Seriot (MIT). They are in `tests/e2e/fixtures` with their licences.
- The comparison uses cars.json and movies.json from [vega-datasets](https://github.com/vega/vega-datasets), citm_catalog.json from [nativejson-benchmark](https://github.com/miloyip/nativejson-benchmark), [GitHub's API description](https://github.com/github/rest-api-description), and the npm package of [Monaco](https://github.com/microsoft/monaco-editor), the text editor of JSON Crack. They are downloaded and not part of this project.
- The camera flights follow "Smooth and efficient zooming and panning" by Jarke van Wijk and Wim Nuij (2003).
- Type: [Spline Sans](https://github.com/SorkinType/SplineSans) and [Spline Sans Mono](https://github.com/SorkinType/SplineSansMono), SIL Open Font License 1.1. The licences are in `web/fonts`.

## Licence

[MIT](LICENSE), Copyright (c) 2026 Briyan Hingrajiya. The work of others in the page and in the tests keeps its own licence, see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). The build puts all of these into `dist/index.html`.
