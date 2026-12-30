# Test report

Written by `sh tests/e2e/run.sh`. Do not edit it by hand: the numbers come from the run, the text further down from `tests/e2e/notes.md` and `tests/e2e/notes/`.

- Date: 2026-12-30
- Machine: Apple M5, macOS 27.2, Node v24.13.1, Playwright 1.63.0
- Page tested: `dist/index.html`, 1,750,454 bytes, SHA-256 `f535f5eadd0963bf43d00f4e2d3e39a0f5ec2b2e6fd1762d694aba2383bbe053`
- Result: **nothing failed, 7 tests did not run**

## This run

| Part | Passed | Failed | Skipped |
|---|---|---|---|
| Unit tests in Blood (type check ok, 0 lint findings) | 62 | 0 | 0 |
| The core as WebAssembly in Node, against `JSON.parse` | 111 | 0 | 7 |
| The page in Chromium, all tests | 193 | 0 | 0 |
| The page in Firefox, main paths of every part | 42 | 0 | 0 |
| The page in WebKit (the engine of Safari), main paths of every part and small screens | 86 | 0 | 0 |
| **All Playwright tests** | **432** | **0** | **7** |

Random comparison by `scripts/compare.mjs`: 20000 documents agree with JSON.parse: 11369 valid, 8631 invalid, 8707 paths followed back, 8113 edits made and undone.

## Failures of this run

None. No test is retried, so a test that fails once shows up here.

## Tests that did not run

- TypeScript takes the types and the document as one of them (core/types-compilers.spec.js, core): tsc is not here
- Go reads and writes the document, with pointers (core/types-compilers.spec.js, core): go is not here
- Go reads and writes the document, without pointers (core/types-compilers.spec.js, core): go is not here
- Rust reads and writes the document, with enums (core/types-compilers.spec.js, core): cargo is not here
- Rust reads and writes the document, with open values (core/types-compilers.spec.js, core): cargo is not here
- Kotlin reads and writes the document, with names where they differ (core/types-compilers.spec.js, core): kotlinc or kotlinx.serialization is not here
- Kotlin reads and writes the document, with every name written out (core/types-compilers.spec.js, core): kotlinc or kotlinx.serialization is not here

## Size of the page

```
      KB  in the page from the start
   494.2  Core, build/atlas.wasm
   227.7  Fonts
    70.3  Worker
   126.5  Page script
     0.8  formats/json-lines.js, its description
     3.3  formats/csv.js, its description
     0.9  formats/yaml.js, its description
     0.9  formats/xml.js, its description
     0.2  tools/compare.js, its description
     0.1  tools/lines.js, its description
     0.1  tools/jq.js, its description
     0.1  tools/odd-ones.js, its description
     0.1  tools/schema.js, its description
     0.1  tools/types.js, its description
     0.1  views/tree.js, its description
     0.1  views/table.js, its description
    44.3  Style
    29.6  Page
    22.6  Licences
      KB  packed, unpacked on first use
     8.5  panel/panel.js, 18.8 KB unpacked
     7.6  stage/stage.js, 15.0 KB unpacked
     0.6  formats/json-lines/work.js, 0.8 KB unpacked
    17.2  formats/csv/work.js, 37.0 KB unpacked
     4.1  formats/yaml/work.js, 6.5 KB unpacked
    23.8  formats/yaml/alone.js, 69.0 KB unpacked
    27.3  formats/xml/work.js, 63.5 KB unpacked
    11.6  tools/compare/panel.js, 25.1 KB unpacked
     8.8  tools/compare/work.js, 16.2 KB unpacked
     1.9  tools/lines/panel.js, 3.1 KB unpacked
     1.0  tools/lines/work.js, 1.5 KB unpacked
    12.4  tools/jq/panel.js, 26.9 KB unpacked
     3.4  tools/jq/work.js, 6.3 KB unpacked
     4.6  tools/jq/alone.js, 8.4 KB unpacked
     3.4  tools/odd-ones/panel.js, 6.7 KB unpacked
    21.7  tools/odd-ones/work.js, 48.0 KB unpacked
     8.9  tools/schema/panel.js, 19.3 KB unpacked
    47.1  tools/schema/work.js, 108.1 KB unpacked
     4.2  tools/types/panel.js, 8.0 KB unpacked
    22.3  tools/types/work.js, 48.2 KB unpacked
     5.2  views/tree/view.js, 9.8 KB unpacked
     1.7  views/tree/work.js, 2.8 KB unpacked
    14.4  views/table/view.js, 33.1 KB unpacked
     2.8  views/table/work.js, 5.5 KB unpacked
    59.2  parts/compare.wasm, 107.2 KB unpacked
   400.1  third_party/jq/jq.wasm, 934.3 KB unpacked
     2.3  third_party/json-schema/drafts.json, 18.5 KB unpacked
     2.4  the rest
  1750.5  together
```

## Faults found in the first build, all mended

The 119 Playwright tests there were then were run against the first build, before anybody had tested it, on 30 December 2026. Only a read-only question was added to that copy, "where is this value drawn", so that the tests could click on it. There, **39 of 119 tests failed** in the last full run: 9 of the core, 18 in Chromium, 5 in Firefox, 7 in WebKit. The number in Chromium moved between 17 and 19 over several runs, because some faults depend on timing. Some tests fail for the same reason, and one core test fails there partly because it needs a function that build does not have. Of the unit tests in Blood, 6 of 46 failed on that core.

| Fault | Test that shows it |
|---|---|
| In Chrome and Safari, lines made with Return in the source panel were lost when saving | letters, Return and Delete give the text one sees; Return at the very end; random typing |
| "Unfold everything" folded everything | folding by knob, key and level; 50 MB; 10,000 levels deep |
| The core stopped when the text changed or was undone while a fold was moving | folding and undoing within one movement; random work (3 seeds) |
| The core stopped on a typed path with a damaged surrogate pair | a path typed by hand never stops the core |
| Undo or an edit while a large text was still being read damaged the text and its history | undo, typing and edits while a large text is still being read; undo at once after a large text was rewritten |
| While the text was broken, the details panel and "Copy value" gave the wrong part of the text | broken text keeps the map; while the text is broken, values still come from the version on the map |
| Opening and closing a value with a carriage return changed it without a word | a text value with a carriage return stays as it is |
| The save key did nothing while a value was open in its field | the save key stores the value that is still open |
| Saving right after a file was picked did nothing | saving at once after a file was picked saves that file |
| Of two files picked quickly, the slower one replaced the newer one | the file picked last wins |
| Keys pressed while a picture was made moved the map inside the picture | a picture of the whole map is the same when keys are pressed meanwhile |
| Words such as `$ref` could not be searched | words that begin with a dollar sign can be searched |
| Escape did not close the menus while a map was open | menus work with keys |
| An empty file did not say that it is empty | errors: say what is wrong and where |
| An SVG with U+FFFE or U+FFFF in its text could not be opened | a drawing is well formed whatever the text holds |
| A card kept an old name after an edit took its name away | an edited map is the map a fresh read gives |
| The column of cut-short UTF-8 was one or more too far | the place of bytes that are not UTF-8; UTF-16, a byte order mark, … |

Mended on the way, without a test that failed before: two quick copies could mix up their answers, and search in large files waited for slow graphics.

## Added for phones and small screens

`tests/e2e/ui/small.spec.js` runs in Chromium and WebKit at 360 by 740, 390 by 844 and 844 by 390 with touch, and at tablet and desktop size where that matters. In Chromium the fingers are touch events from its debugger. WebKit under Playwright knows only a tap, so there drags and pinches are pointer events made in the page. Chromium can pretend to have a notch. In WebKit the test writes the sizes of the notch into the page, so there it proves the layout but not that the page asks the phone. The keyboard of a phone is played by a lower page.

Faults these tests found while the version for phones was made, all mended:

| Fault | Test that shows it |
|---|---|
| In WebKit the menu could not be opened a second time after the list of keys had been opened from it | the menu reaches everything the bar has no room for |
| The menu, opened right after an undo, still showed redo as not possible | tap, double tap, drag with inertia, … |
| Pressing the menu button while the menu was leaving closed it for good | the same two |
| After the phone was turned, the path in the details could hide its last part | a long path shows its end … |
| The overview was there at the start until the map was moved | the overview leaves when the whole map is in view … |

Then two people checked the finished version, one the phones and one the repository. What they found, all mended. The tests were run against the build from before the changes too, and there each of them failed:

| Fault | Test that shows it |
|---|---|
| In windows from 861 to 1024 pixels wide, Open and Arrange lay on the buttons of the search | the bar has room for everything in a window of any width |
| A pinch on the bars enlarged the page, and the map gave no way back | the zoom of the browser itself (2 tests, Chromium only: WebKit under Playwright cannot do it) |
| Between 560 and about 670 pixels the typed search could not be read | room in the bar |
| On a phone on its side, Done and the message about a wrong value were cut off | editing on a phone on its side (2 tests) |
| The page about a broken file was wider than a phone | a broken file fits the screen … |
| With the page enlarged to 200 percent on a phone, controls were outside the screen | 195 by 422 and 240 by 520 … |
| A click on the map after typing drew a frame around the map | a click on the map draws no frame around it … |
| On a tablet the second line of a long path stuck out of the details | a long path stays inside the details |
| The Save menu stayed open after its button had left | a small menu leaves with its button |
| On a phone nothing said that changes were not saved | the menu says when changes are not saved |
| The covered map could be reached with Tab while the source was open | what lies under the open source cannot be reached |

While mending these, one more was found: opening a broken file while the source covered the map of a phone showed no message. See "a broken file says so when the source was open before".

## Open points

- The check for repeated keys can be slow for a file made on purpose so that many keys share a hash. This is known from the code and was not measured.
- The limits listed in the README under "What does not work yet" still hold.

- In Firefox under Playwright, a test now and then takes 10 seconds longer. The wait is in opening a new tab, before this page is asked for. It was not seen with an empty page. Firefox itself, used by a person, was not tried.

## Looked at by eye

The PNG of the whole map, the PNG of the view and the SVG, in light and dark, opened as pictures: all 28 cards, lines, names and colours of the voyage sample are there and nothing is cut off. The SVG uses the monospace font of the reader's system, so its letters look a little different. Also the start page, the map, an open menu, a map of 14,975 cards and the error page. For the version for phones: every picture in `docs/screenshots`, and the start page, map, menus, search, editing, source and list of gestures at the three phone sizes, light and dark.

## Comparison with JSON.parse

- 24,000 generated documents, valid and damaged, gave the same verdict and the same values.
- All 318 files of JSONTestSuite: 317 decide as `JSON.parse` does. The other one starts with a byte order mark, which this program accepts on purpose.
- Also big integers, lone surrogates, repeated keys, 10,000 and 1,000,000 levels, empty input, and a file of 50 MB compared value by value.
- `JSON.parse` itself has a fault in V8 (Node 24.13.1 and Chromium 153): after `{"k1":1,"\\":1}`, the text `{"k1":1,"\/":1}` comes back with the key `\`. Firefox and WebKit are right. The tests spell keys in another way for the reference, so this does not hide or cause a difference. `scripts/compare.mjs` does not have this protection.

## Not tested

- The Safari app itself. WebKit as Playwright ships it was used.
- Firefox and WebKit beyond the main paths, and small screens in Firefox. The long and rare cases run in Chromium only.
- A real phone: Safari on iOS, Chrome on Android, their own keyboards, the notch and the home bar, and the zoom of an iPhone when a field is touched. The page follows the known rules for these (letters of 16 pixels in fields, safe areas), but nobody has held it in the hand.
- Real fingers, a real track pad, a visible window, screens above 60 Hz.
- Screen readers.
- A real lack of memory. The stop of the core is forced.
- Windows and Linux.
- Speed. The numbers in the README are from a run on an earlier build, see `docs/benchmarks.md`.

## Comparing two files

`tests/e2e/core/compare.spec.js` holds the comparison against a reader, an equality and a JSON Patch program written for the test, with numbers as texts. For random pairs of documents it checks that there are no differences exactly when both are equal, that the patch gives the new document, and that the map of both without what was added or removed is the old or the new document again. `tests/e2e/ui/compare.spec.js` compares in the page.

Faults these tests found while this was made, all mended:

| Fault | Test that shows it |
|---|---|
| A removed copy of a repeated key could be shown before an earlier copy of that key | the patch and the map are right for documents of any kind |
| The note about numbers written differently named no path | from two files to a report and back again |
| Applying the patch for the proof took minutes for a list of 400,000 changed items | none, tried by hand |

Tried once by hand: two files of 50 MB with 1,559 known differences, all found, with the patch proven. Lists of 400,000 items that have nothing in common, stand in reverse or all differ a little: each took under 15 seconds with its patch, and the map stood still for up to a second.

Not tried: files between 100 and 200 MB together in the page, and a screen reader.

## CSV

`tests/e2e/core/csv.spec.js` cuts 6,000 random texts into cells and compares them with a slow reference that goes letter by letter. It writes 2,500 random lists of objects as CSV, reads them back and compares every value as it is written, numbers and types included. `tests/e2e/ui/csv.spec.js` uses the page, a phone among others, and opens and saves 1,000,000 rows of about 100 MB while it looks for the longest time in which the page did nothing for others.

Faults these tests found while this was made, all mended:

| Fault | Test that shows it |
|---|---|
| Of two choices made quickly in the window for saving, the first one was lost | saving a list of objects shows what is lost and lets one choose |
| A postcode without a leading zero, in a column of text, came back with quotes around it | a file that was only looked at goes back as it was |
| The source of a large file, scrolled to its end right after it opened, jumped away from the end when its rows were cut to the width. This was there before | the source of a large file scrolls to its last row and follows the map |

This last test failed about one time in six on a busy computer, because it looked for a text that the new width cuts in two. It now finds the text in both cases.

Not tried: Excel, Numbers, LibreOffice and other spreadsheets. What the page says they do with a formula, a byte order mark, leading zeros and the number of rows is common knowledge and was not checked here.

## Tools, formats and views: what they share

`tests/e2e/ui/foundation.spec.js` runs against two more pages that `tests/e2e/setup.js` builds: one with the small tool, format, view and Blood package of `examples/`, and one with none at all. The second one shows that an empty registry leaves no trace.

Faults these tests found while this was made, all mended:

| Fault | Test that shows it |
|---|---|
| In a page on disk, the worker of Safari could not start a part or read a packed one | a file of another format opens as JSON and says so; the menu of tools works with keys … (WebKit) |
| With two exports in one line, a module got `undefined` for the second name without a word | the build refuses a description that would clash or weigh too much |

Not tried: another program around the page, such as an editor. The handle for it was called from a script inside the page.

## Filter with jq

`tests/e2e/core/jq.spec.js` runs 176 filters and compares every result and every error with what jq 1.8.2 answered on a computer (`fixtures/jq.json`). It cuts documents into pieces at random places and expects the same document, runs the examples made from nasty documents, and checks that the hints give advice that works. `tests/e2e/ui/jq.spec.js` uses it in the page: filters without end, one that eats the memory, mistakes, history, edits, JSON Lines, a large result, and a phone.

Faults these tests and trials found while this was made, all mended:

| Fault | Found by |
|---|---|
| Reading a document took quadratic time, because memory grew in small steps | a file of 61 MB |
| Half a surrogate pair at the border of two pieces was lost, or made jq refuse the document | random texts |
| Repeated keys were counted too often when a dropped value had some of its own | random documents |
| The filter line moved while typing when the line about the result appeared | looking at it |

Tried once by hand. The test files of jq itself: all of those for regular expressions, base64 and addresses pass, 525 of 550 in `jq.test` and 229 of 231 in `man.test`. The rest needs modules, files or variables of the system, goes 10,000 levels deep, or differs in the order of two messages. A file of 114 MB in the page: each of five filters answered, and the page never stood still for longer than 44 ms. In Node, 122 MB of ordinary data took 1.4 GB of memory, and 58 MB of `{"a":1}` took 3.7 GB.

jq 1.7.1 of macOS gave other answers to 26 of 179 filters: other words in errors, `%Z`, a long number rounded by a minus sign, and `ltrimstr(1)`, which is an error since 1.8.

Not tried: files between 114 and 150 MB in the page, large files in Firefox and WebKit, a real phone, and a screen reader.

## JSON Lines

`tests/e2e/core/json-lines.spec.js` makes random files with a fixed seed: good and broken lines, blank ones, both line ends, a byte order mark, and edits. It compares items, wrong lines, saved text and the JSON list with what `JSON.parse` says about each line alone. `tests/e2e/ui/json-lines.spec.js` goes through the page, with a file of 300,000 lines and on a phone.

Faults found while this was made, all mended:

| Fault | Found by |
|---|---|
| A file whose first line is a complete value was refused as JSON before the other lines were looked at | `core/lines_tests.blood` |
| With many broken lines, each row of the source looked through all of them, and the panel stayed empty | looking at a file of 500,000 lines |
| The button for broken lines in the menu of a phone did nothing | looking at the page on a phone screen |

Not tried: JSON Lines above 85 MB, one line of many megabytes in the page, stopping a long save as a list, real phones, screen readers.

## Check the data

`core/odd-ones.spec.js` puts twelve kinds of mistakes into lists of 300 and 3,000 people, at random places with a fixed seed, and expects one sentence with the exact count and exactly those places. Lists without a mistake have to stay silent. What JavaScript does to a number is compared with exact arithmetic for 20,000 numbers.

Tried once by hand, not part of the tests: 1,357 public JSON files (vega-datasets, caniuse, world-countries, MDN, GitHub, Nobel prizes, USGS and others; 816 are small files of caniuse alone and 368 of world-countries). 45 had findings, 76 in all. Every one was read and is true. Some of the differences are surely meant, such as the root of a tree that has no `parent`. In 9.8 million values the longest piece of work without a pause was 11 ms, measured in Node on a busy computer.

Not tested: a real screen reader, and a file with many thousand different kinds of objects in a phone's memory.

## JSON Schema

`core/schema.spec.js` runs the official JSON Schema Test Suite (commit e050c44, 30 December 2026) for drafts 4, 6, 7, 2019-09 and 2020-12, required and optional, each test in two ways: listing all faults, and stopping at the first. The tests of proposals are left out. Schemas that a test refers to are given as files. All pass except four optional ones of draft 7 about `contentMediaType` and `contentEncoding`. 12,000 random patterns are compared with the regular expressions of the browser, and 1,200 random documents have to fit the schema made from them, one in ten of these schemas also by the rules for schemas.

Tried once by hand, not part of the tests: eight public schemas (compose, dependabot, GeoJSON, GitHub workflows, OpenAPI 3.0 and 3.1, renovate, tsconfig) with 1,500 random documents each gave the same answer as Ajv 8.17.1, except for one that has rules beside `$ref` in draft 7, which Ajv uses and the draft does not. The descriptions of GitHub's API (280,000 values) fit the schemas of OpenAPI, and 14.6 MB of country borders fit that of GeoJSON. A document of 109 MB with 3.9 million values was checked in Node, with no piece of work longer than 9 ms. So was a small document with the 1.1 MB schema of Kubernetes, and with one of 11 MB.

Not tested: a real screen reader, and schemas above 11 MB.

## All parts together

Three independent checks went over the page once all formats, tools and views were in it: one with difficult data, one of the interface, one of speed and safety. `tests/e2e/ui/together.spec.js` has what they found where two parts meet, `tests/e2e/core/formats.spec.js` how a format is recognised, and the rest is in the tests of each part. Each test failed before the repair.

| Fault | Test that shows it |
|---|---|
| A CSV file read with "Empty cells: Left out" lost a column that was empty in every row, or its order | a file that goes back keeps its columns, their order and their names |
| "Open as a document" of jq threw away changes without a question | a result of jq does not replace unsaved changes without a question |
| A value being typed was lost when a view, a search or a second file took its place | what stands in an open field is stored before something else takes its place |
| A text that begins with 30 comments and is not XML stopped the page for good | no start of a file holds up the page while its format is found |
| `debug` and `error` of jq on a large document stopped the page | long messages of jq do not hold up the page |
| After a click on a choice in a panel no key worked, and the focus was lost with a button that went | keys work after a choice in a panel, and the focus stays in the panel |
| After a file was stopped, the options of the open file read the other one | a file that was stopped is gone, also when the open one is read in another way |
| A web address of 12 MB, such as a picture, ended the check with a schema | a very long text is checked by its form, and does not end the check |
| A first row made for it kept CSV busy for more than a minute | a first row made to be slow is read at once |
| A long message moved the buttons at the bottom out of the window | the bottom line keeps its buttons, and a table without room has two lines above it |

Not tried: two features at once with files above 20 MB, except the comparison.

## Make types

`core/types.spec.js` checks up to 4,000 random documents against their own types with a judge written for the test: every value has to fit, whether dictionaries are looked for or not. It compares the four texts for one nasty document with files in `fixtures/types`.

`core/types-compilers.spec.js` gives 70 documents, nasty and random, to the real compilers. They have to compile the types, read the document, and write it again with the same values. It is skipped where a compiler is missing, and they are not part of this project. The folder in `TYPES_TOOLS` may hold them, as the top of the file says. Run by hand on 30 December 2026, all passed, with TypeScript 5.9.3, Go 1.27.5, Rust 1.101.0 with serde 1.0.228 and serde_json 1.0.149, and Kotlin 2.5.0 with kotlinx.serialization 1.13.0. The first run fetches serde from crates.io.

Faults these tests found while this was made, all mended:

| Fault | Found by |
|---|---|
| In a chain of joined objects, null could get lost | random documents |
| serde stops the compiler when `rename_all` meets a name that begins with a letter such as `名` | Rust |
| serde_json is wrong in the last digit of some numbers unless its feature `float_roundtrip` is on | Rust |
| A Go type made from `json.Number` alone does not read numbers | Go |
| kotlinx.serialization reads a `JsonPrimitive` of any size, but rounds it in writing | Kotlin |

Not tested: a real screen reader, other versions of the compilers, Kotlin outside the JVM.

## Tree and table

`tests/e2e/core/views.spec.js` folds 140 random documents in 1,680 random steps, and reads, sorts and filters 700 random lists with repeated keys, mixed types and numbers of up to 24 digits and exponents. It compares every row and cell with a slow reference that shares no code with the core. One table has a million rows, one of them with 20,002 keys. `tests/e2e/ui/views.spec.js` works both in the page with the mouse, keys and a phone.

Faults these tests found while this was made, all mended:

| Fault | Test that shows it |
|---|---|
| Two quick keys in the tree: the second one closed the branch that the first had opened | the tree folds, moves with the keys … |
| Fast keys in the table: the late answer to an earlier selection moved the place back | the table is worked by keys alone … |
| WebKit reported a loop of size changes each time the details came or went beside a view | the table sorts, filters and edits … |

Found by hand: with one long line in the open source panel, every change of the page took half a second, because all colours of the line were painted anew. Now only those near the part in view are there.

Seen once and not again in some 35 tries: with a file of 105 MB the tree did not appear within 30 seconds. The cause is not known. A view now asks again when its question was stopped on the way.

Not tried: screen readers, and a real phone.

## XML

`ui/xml.spec.js` reads 2,400 random files, two of three broken in one place, with our parser and with the one of Chromium, and compares what they hold, or whether both refuse them. Chromium differs from the standard in two points, which the test leaves out: it takes `</a>` inside the value of an attribute, and leaves entities within entities as they are there. `xmllint` agrees with us on both.

`core/xml.spec.js` saves 1,000 random files unchanged (the same bytes have to come back), with other values, and written anew, and reads each again. 500 random JSON documents go to XML and back.

Tried once by hand, not part of the tests:

- The W3C test suite for XML 1.0 (2013), without the tests for namespaces, for version 1.1 and for older editions. Of 932 files that must be read, 12 are refused, all for entities that stand for tags. Of 993 files that must be refused, 344 are read. Except for two empty files, a wrong encoding name and references to outside, all of these have their mistake in the document type or in another file, where we do not look.
- 1,868 XML files, drawings and property lists that lay on a Mac: all were read as Chromium reads them, except three, which are the points above and a wrong character in the address of a document type. All came back unchanged, except for the name of the encoding where it was not UTF-8.
- An XML file of 115 MB with 9.5 million values opened in Chromium, and came back unchanged when it was saved.

## YAML

`core/yaml.spec.js` runs all 402 cases of the YAML test suite of 17 January 2022 through reading: 94 have to be refused, and the values of the others are compared where the suite has JSON for them. 2,000 random documents and 110 dangerous texts, each in every place it can stand, are saved as YAML and read back, and compared value by value with the numbers as written.

Tried once by hand, not part of the tests: 1,576 documents saved as YAML were read by js-yaml 4.3.3, yaml 2.9.1 and the YAML of Ruby (libyaml, version 1.1 of YAML). All texts, keys and lists came back the same, with one exception: Ruby takes the key `"<<"` for a merge key although it has quotes. Numbers such as `1E971`, too large for a computer, are text for js-yaml 4 and Ruby. A YAML file of 96 MB with 7.6 million values opened in Chromium.

Not tested: half surrogate pairs in YAML files for other programs. They are written as `\ud800`, which some refuse.

## Every test

### core/compare.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| each difference is told once and in the right place | core | passed | 0.0 s |
| numbers are compared as they are written or by their amount, never as floats | core | passed | 0.0 s |
| a mistake is told for the file it is in, and a mark at the start is no mistake | core | passed | 0.0 s |
| items on the map of both keep the place they have in their own file, and come from where they were | core | passed | 0.0 s |
| the patch and the map are right for documents of any kind | core | passed | 20.0 s |

### core/csv.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| random text is cut into the same cells as the reference does | core | passed | 2.8 s |
| what is written comes back the same, with types, for random lists of objects | core | passed | 2.8 s |
| the separator is recognised, also when others occur in the cells | core | passed | 0.0 s |
| numbers only where nothing is lost, for a column as a whole | core | passed | 0.0 s |
| names: none, repeated, empty, and years | core | passed | 0.0 s |
| uneven rows are kept and told with their line | core | passed | 0.0 s |
| what cannot be read is told with its place, and old encodings are read | core | passed | 0.0 s |
| writing says what is lost: null, missing, empty, formulas, halves and names that clash | core | passed | 0.0 s |
| the rows come from the list one would expect, and other documents still give a table | core | passed | 0.0 s |
| a file that was only looked at goes back as it was | core | passed | 0.0 s |
| a file that goes back keeps its columns, their order and their names | core | passed | 0.0 s |
| a first row made to be slow is read at once | core | passed | 0.1 s |

### core/doc.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| every value reads the same as from the core | core | passed | 4.0 s |
| marks reach what is folded away, and go | core | passed | 0.0 s |
| a place that cannot be read is told by line and column | core | passed | 0.0 s |

### core/editing.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| an edited map is the map a fresh read gives, and undo goes all the way back | core | passed | 13.2 s |
| random work with folds, search, typing, edits and undo, seed 1 | core | passed | 6.2 s |
| random work with folds, search, typing, edits and undo, seed 2 | core | passed | 6.5 s |
| random work with folds, search, typing, edits and undo, seed 3 | core | passed | 6.2 s |
| undo, typing and edits while a large text is still being read lose nothing | core | passed | 0.0 s |
| while the text is broken, values still come from the version on the map | core | passed | 0.0 s |
| a path typed by hand never stops the core | core | passed | 12.7 s |
| search finds what a plain search over the decoded data finds | core | passed | 1.6 s |
| a drawing is well formed whatever the text holds | core | passed | 0.0 s |
| the place of bytes that are not UTF-8 is their first byte | core | passed | 0.0 s |

### core/formats.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| no start of a file holds up the page while its format is found | core | passed | 2.3 s |

### core/jq.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| 176 filters say what jq 1.8.2 says, word by word | core | passed | 0.2 s |
| a document comes through unchanged but for what is counted, wherever its pieces are cut | core | passed | 8.0 s |
| results of any number make one valid list, and texts stay texts in it | core | passed | 0.0 s |
| lines go to the filter one by one, without the broken ones, and errors tell the item | core | passed | 0.0 s |
| what ends jq is told, and a long filter is asked at every result | core | passed | 0.1 s |
| examples made from any document run without an error | core | passed | 0.4 s |
| hints fit the mistakes people make, and what they advise works | core | passed | 0.0 s |

### core/json-lines.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| random files give the items and the wrong lines that each line gives by itself | core | passed | 1.9 s |
| tools read the list of a JSON Lines file like any other | core | passed | 0.0 s |

### core/odd-ones.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| mistakes put into a list are found, one by one, with exact counts and places | core | passed | 0.3 s |
| lists without a mistake stay silent | core | passed | 0.1 s |
| repeated keys and names, and texts that say the same in another spelling | core | passed | 0.0 s |
| rows of a table, lists in disguise and what several keys share | core | passed | 0.0 s |
| numbers that JavaScript changes, against exact arithmetic | core | passed | 0.1 s |
| spelling and forms | core | passed | 0.0 s |
| shapes that are hard to go through, and the stop | core | passed | 0.0 s |
| two misspellings of one key are both named where a third thing has neither | core | passed | 0.0 s |

### core/reference.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| 6,000 generated documents, seed 101 | core | passed | 13.9 s |
| 6,000 generated documents, seed 202 | core | passed | 14.5 s |
| 6,000 generated documents, seed 303 | core | passed | 14.7 s |
| 6,000 generated documents, seed 404 | core | passed | 12.9 s |
| the 318 files of JSONTestSuite | core | passed | 0.0 s |
| nasty: big and small numbers | core | passed | 0.0 s |
| nasty: lone and paired surrogates | core | passed | 0.0 s |
| nasty: repeated keys | core | passed | 0.0 s |
| nasty: keys of Object.prototype | core | passed | 0.0 s |
| nasty: nothing inside | core | passed | 0.0 s |
| nasty: white space of every kind | core | passed | 0.0 s |
| nasty: one value | core | passed | 0.0 s |
| nasty: zero bytes in text | core | passed | 0.0 s |
| nasty: raw line separators | core | passed | 0.0 s |
| nasty: a long key | core | passed | 0.0 s |
| nasty: numbers with 100,000 digits | core | passed | 0.0 s |
| empty input and input of white space say so | core | passed | 0.0 s |
| 10,000 levels, and 1,000,000 levels, closed and not closed | core | passed | 1.8 s |
| 50 MB of mixed data gives the same values as JSON.parse | core | passed | 15.5 s |

### core/schema.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| the official JSON Schema Test Suite | core | passed | 0.3 s |
| each fault has its place and a plain sentence, with numbers as written | core | passed | 0.0 s |
| a choice that can only mean one thing tells what is wrong inside it | core | passed | 0.0 s |
| what cannot be decided is said, and never told as a fault | core | passed | 0.0 s |
| mistakes in a schema are told and left out | core | passed | 0.0 s |
| depth, and schemas made to take forever, do not harm | core | passed | 0.3 s |
| patterns answer as in the browser, and none can hang | core | passed | 3.0 s |
| a made schema: merged lists, trees, dictionaries and forms | core | passed | 0.0 s |
| a made schema is sound and accepts its document, whatever is in it | core | passed | 4.2 s |
| a very long text is checked by its form, and does not end the check | core | passed | 0.9 s |

### core/types-compilers.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| TypeScript takes the types and the document as one of them | core | core: skipped | 0.0 s |
| Go reads and writes the document, with pointers | core | core: skipped | 0.0 s |
| Go reads and writes the document, without pointers | core | core: skipped | 0.0 s |
| Rust reads and writes the document, with enums | core | core: skipped | 0.0 s |
| Rust reads and writes the document, with open values | core | core: skipped | 0.0 s |
| Kotlin reads and writes the document, with names where they differ | core | core: skipped | 0.0 s |
| Kotlin reads and writes the document, with every name written out | core | core: skipped | 0.0 s |

### core/types.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| the nasty document in typescript | core | passed | 0.0 s |
| the nasty document in go | core | passed | 0.0 s |
| the nasty document in rust | core | passed | 0.0 s |
| the nasty document in kotlin | core | passed | 0.0 s |
| every random document fits its own types | core | passed | 8.0 s |
| dictionaries are told from objects | core | passed | 0.0 s |
| what is the same is there once, and what is not stays apart | core | passed | 0.0 s |
| numbers at the edges, and the names of things | core | passed | 0.0 s |
| a value, lines, and documents that are too much | core | passed | 1.2 s |

### core/views.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| the tree lists what is open, whatever is folded, and finds every value in it | core | passed | 1.9 s |
| what is open stays open when the text changes around it | core | passed | 0.0 s |
| a table keeps every value, sorts exactly, filters and finds, on nasty lists | core | passed | 2.3 s |
| the lists offered are lists of things, the longest first | core | passed | 0.0 s |
| a million rows with a wide row among them | core | passed | 1.7 s |

### core/xml.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| what each part of a file becomes | core | passed | 0.0 s |
| entity bombs, outside references and endless nesting do no harm | core | passed | 0.0 s |
| a broken file is told by line and reason | core | passed | 0.0 s |
| the encoding a file names is read, and it is saved as UTF-8 | core | passed | 0.0 s |
| after changes to values only these differ in the file | core | passed | 0.0 s |
| property lists are values, and keep their kinds | core | passed | 0.0 s |
| JSON becomes XML that people would write, and what is lost is said | core | passed | 0.0 s |
| keys and names turn into each other without loss | core | passed | 0.1 s |
| random JSON comes back from XML with all its texts, and random XML with everything | core | passed | 4.2 s |
| a text without a telling name is taken for XML only when it looks like it | core | passed | 0.0 s |
| what other programs refuse is not written without a word | core | passed | 0.1 s |

### core/yaml.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| all 402 cases of the YAML test suite | core | passed | 0.1 s |
| numbers, words and dates by YAML 1.2, as they are written | core | passed | 0.0 s |
| what JSON lacks is filled in or said | core | passed | 0.0 s |
| merge keys: what stands in the object wins, then what comes first | core | passed | 0.0 s |
| files made to explode or to nest without end are refused in time | core | passed | 0.9 s |
| a text without a telling name is taken for YAML only when it looks like it | core | passed | 0.0 s |
| a broken file is told by line and reason | core | passed | 0.0 s |
| saved YAML looks like people write it | core | passed | 0.0 s |
| saved YAML reads back to the same data: dangerous texts and random documents | core | passed | 8.5 s |

### ui/compare.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| from two files to a report and back again | chromium, firefox, webkit | passed | 3.9 / 8.0 / 5.4 s |
| the kinds filter the list, the steps and the colours | chromium | passed | 1.6 s |
| how it compares can be chosen | chromium | passed | 1.2 s |
| files dropped and text pasted reach the comparison | chromium | passed | 1.3 s |
| files of other formats are compared as the JSON they become | chromium | passed | 1.1 s |
| starting with nothing open, and changing the document while the panel is there | chromium | passed | 2.1 s |
| two large files are compared while the page goes on | chromium | passed | 2.1 s |
| on a phone the map stays in view above the sheet, and fingers reach everything | chromium | passed | 3.7 s |

### ui/csv.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| a CSV file opens, is read in another way, and goes back | chromium, firefox, webkit | passed | 0.9 / 3.2 / 2.4 s |
| saving a list of objects shows what is lost and lets one choose | chromium | passed | 2.4 s |
| a quote that is never closed is shown, and the file can be read without quotes | chromium | passed | 0.5 s |
| a text file that holds a table is recognised, and other text is not | chromium | passed | 0.8 s |
| JSON Lines become a table, without the lines that cannot be read | chromium | passed | 1.1 s |
| on a phone the ways to read and to save are within reach | chromium | passed | 3.9 s |
| a million rows of 100 MB open and are saved without holding up the page | chromium | passed | 6.1 s |

### ui/foundation.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| with nothing registered: the page shows no trace of tools, formats and views | chromium | passed | 0.9 s |
| the examples: a file of another format opens as JSON and says so | chromium, firefox, webkit | passed | 1.9 / 5.1 / 3.2 s |
| the examples: the content decides when the name says nothing | chromium | passed | 0.8 s |
| the examples: a file that its format cannot read shows the place | chromium | passed | 0.4 s |
| the examples: the bar has room for the switch and the name of the format in a window of any width | chromium | passed | 1.4 s |
| the examples: what a format cannot hold is said before saving | chromium | passed | 1.8 s |
| the examples: reading a large file of another format can be stopped | chromium | passed | 4.8 s |
| the examples: the menu of tools works with keys, and a tool that needs a map waits for one | chromium, firefox, webkit | passed | 0.8 / 2.5 / 1.0 s |
| the examples: a result list leads to places on the map, and lives beside the source and the details | chromium | passed | 1.4 s |
| the examples: the panel gets the width a person gives it, and keeps it | chromium | passed | 2.5 s |
| the examples: work can be stopped, and ends when the document changes under it | chromium | passed | 3.6 s |
| the examples: a new document closes a tool about the old one | chromium | passed | 3.3 s |
| the examples: a text as a result can be copied and saved | chromium | passed | 0.7 s |
| the examples: marks are on the map near, far and in the overview, and go with the tool (light) | chromium | passed | 3.8 s |
| the examples: marks are on the map near, far and in the overview, and go with the tool (dark) | chromium | passed | 3.7 s |
| the examples: another view keeps the selected value, and the map comes back to it | chromium, firefox, webkit | passed | 1.5 / 12.1 / 1.5 s |
| the examples: a view that starts while the source is broken says so and comes when it is mended | chromium | passed | 0.9 s |
| the examples: a program around the page opens, hears and saves | chromium, firefox, webkit | passed | 1.4 / 2.3 / 1.6 s |
| the examples: another page cannot reach the handle, by a frame or by messages | chromium | passed | 0.5 s |
| on a phone: the tool is a sheet that rests low, half way and high, and makes room for the details | chromium | passed | 5.3 s |
| on a phone: the menu has the views, what the file was, and its options | chromium | passed | 2.9 s |
| the build refuses a description that would clash or weigh too much | chromium | passed | 0.4 s |

### ui/hard.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| nothing is lost: a text value with a carriage return stays as it is when nobody types | chromium | passed | 1.7 s |
| nothing is lost: the save key stores the value that is still open in its field | chromium | passed | 1.2 s |
| nothing is lost: undo at once after a large text was rewritten | chromium | passed | 2.6 s |
| nothing is lost: saving at once after a file was picked saves that file | chromium | passed | 1.2 s |
| nothing is lost: the file picked last wins, also when it is read first | chromium | passed | 1.1 s |
| nothing is lost: changes are not thrown away without a question | chromium | passed | 1.1 s |
| nothing is lost: an input method (IME) writes into the source | chromium | passed | 1.0 s |
| files: 50 MB: open, search, edit, undo and save | chromium | passed | 3.8 s |
| files: 10,000 levels deep | chromium | passed | 1.9 s |
| files: UTF-16, a byte order mark, bytes that are not UTF-8, and a file that is too large | chromium | passed | 2.4 s |
| files: a long list shows 24 rows, and search opens the rest | chromium | passed | 1.6 s |
| files: the source of a large file scrolls to its last row and follows the map | chromium | passed | 2.2 s |
| motion: folding and undoing within one movement does not stop the core | chromium | passed | 4.9 s |
| motion: a hand stops a flight where it is, and nothing jumps | chromium | passed | 3.1 s |
| motion: with reduced motion everything is there at once | chromium | passed | 0.9 s |
| motion: a picture of the whole map is the same when keys are pressed meanwhile | chromium | passed | 3.3 s |
| looks and hands: every control shows its focus | chromium | passed | 1.6 s |
| looks and hands: menus work with keys | chromium | passed | 1.1 s |
| looks and hands: the source panel is resized with the mouse and with keys | chromium | passed | 0.9 s |
| looks and hands: marks for repeated keys and for numbers JavaScript would change | chromium | passed | 1.1 s |
| looks and hands: a phone: tap, drag, pinch | chromium | passed | 2.2 s |
| looks and hands: the window can change its size | chromium | passed | 3.1 s |
| the zoom of the browser itself: a pinch on the bars does not enlarge the page | chromium | passed | 3.1 s |
| the zoom of the browser itself: a page enlarged at the source is made small again on the map | chromium | passed | 2.9 s |
| a file dropped by the system opens | chromium | passed | 0.3 s |
| when the core stops, edits can still be saved and work goes on | chromium | passed | 1.4 s |

### ui/jq.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| an example, a filter by hand, the map and a file | chromium, firefox, webkit | passed | 2.8 / 4.3 / 3.0 s |
| a filter without end stops by hand, or makes way for the next one, and the page goes on | chromium | passed | 13.4 s |
| mistakes are told in the words of jq with a hint, and what was there stays | chromium | passed | 5.1 s |
| filters used before come back with the arrow keys, also another day, until they are forgotten | chromium | passed | 2.2 s |
| the result follows edits, another file and the choice for JSON Lines | chromium | passed | 4.5 s |
| a large document: the start is shown, everything is saved and drawn | chromium | passed | 4.1 s |
| on a phone the filter, the result and the buttons fit, and too large a file is refused | chromium | passed | 7.0 s |

### ui/json-lines.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| an edited file differs from the opened one only in that value | chromium, firefox, webkit | passed | 1.6 / 3.3 / 2.2 s |
| the content decides when the name promises something else | chromium | passed | 1.8 s |
| a list becomes JSON Lines, every value as it was written | chromium | passed | 0.9 s |
| broken lines are listed, shown in the source, and mended there | chromium | passed | 1.8 s |
| a file without a line that can be read says so, and bytes that are no text are kept | chromium | passed | 2.2 s |
| three hundred thousand lines open as a few groups, and any line is a step away | chromium | passed | 4.8 s |
| on a phone the menu leads to the broken lines and back | chromium | passed | 2.4 s |

### ui/main.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| opening: starts from disk without a network and without errors | chromium, firefox, webkit | passed | 0.4 / 2.0 / 0.5 s |
| opening: a chosen file becomes a map | chromium, firefox, webkit | passed | 0.7 / 1.3 / 1.0 s |
| opening: a dropped file becomes a map | chromium, firefox, webkit | passed | 0.3 / 1.5 / 0.5 s |
| opening: pasted text becomes a map | chromium, firefox, webkit | passed | 1.8 / 2.3 / 2.0 s |
| opening: every sample opens | chromium, firefox, webkit | passed | 2.3 / 3.5 / 2.9 s |
| typing in the source: letters, Return and Delete give the text one sees | chromium, firefox, webkit | passed | 1.0 / 1.2 / 1.1 s |
| typing in the source: random typing, deleting and selecting gives the text a plain model gives | chromium, firefox, webkit | passed | 1.2 / 2.1 / 2.3 s |
| typing in the source: Return at the very end, then more text, loses no line | chromium, firefox, webkit | passed | 0.5 / 0.9 / 0.7 s |
| typing in the source: broken text keeps the map, says where, and values still come from the map | chromium, firefox, webkit | passed | 1.7 / 2.3 / 2.4 s |
| errors: say what is wrong and where | chromium, firefox, webkit | passed | 1.1 / 1.6 / 1.2 s |
| errors: can be mended in place | chromium, firefox, webkit | passed | 0.5 / 10.6 / 0.8 s |
| moving: a drag moves the map by the same distance, and the wheel, keys and buttons zoom | chromium, firefox, webkit | passed | 3.2 / 3.5 / 3.2 s |
| moving: the overview moves the map | chromium, firefox, webkit | passed | 2.3 / 2.6 / 2.6 s |
| folding by knob, key and level, and folding again before it ends | chromium, firefox, webkit | passed | 2.9 / 3.7 / 3.1 s |
| search over keys and values, forth and back, and by path | chromium, firefox, webkit | passed | 2.0 / 2.1 / 2.1 s |
| words that begin with a dollar sign can be searched | chromium, firefox, webkit | passed | 1.5 / 1.9 / 1.8 s |
| the map and the source follow each other | chromium, firefox, webkit | passed | 1.8 / 2.7 / 1.9 s |
| a value edited on the map changes only itself in the saved file | chromium, firefox, webkit | passed | 2.4 / 3.0 / 2.5 s |
| a wrong value is refused, Escape gives up, and the kind can be changed | chromium, firefox, webkit | passed | 2.0 / 2.4 / 2.0 s |
| pictures and drawings are saved | chromium, firefox, webkit | passed | 1.5 / 2.1 / 2.0 s |
| light, dark, and the choice is kept | chromium, firefox, webkit | passed | 0.8 / 11.1 / 1.0 s |
| the whole way with keys alone | chromium, firefox, webkit | passed | 1.0 / 10.6 / 1.0 s |
| the bar has room for everything in a window of any width | chromium, firefox, webkit | passed | 1.6 / 1.7 / 1.5 s |
| a click on the map draws no frame around it, a key does | chromium, firefox, webkit | passed | 0.9 / 1.2 / 1.1 s |

### ui/odd-ones.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| a finding tells what is odd, leads to its places and marks them | chromium, firefox, webkit | passed | 1.5 / 1.4 / 1.6 s |
| a clean file is called clean, another file is checked at once, and old places go | chromium | passed | 3.2 s |
| text from the file stays text | chromium | passed | 0.7 s |
| a million values are checked while the page goes on, and the check can be stopped | chromium | passed | 3.6 s |
| on a phone the findings are a sheet that makes way for the place | chromium | passed | 2.4 s |

### ui/schema.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| faults lead to their places, one rule can be picked, and mending clears them | chromium, firefox, webkit | passed | 2.8 / 13.3 / 3.0 s |
| what a schema lacks can be given, and mistakes in it are told | chromium | passed | 1.2 s |
| a schema made from the document can be saved, used, and checked itself | chromium | passed | 1.9 s |
| a million values and a pattern made to hang: the page goes on, and it can be stopped | chromium | passed | 5.2 s |
| on a phone the faults come first in the sheet, and everything can be tapped | chromium | passed | 2.4 s |

### ui/small.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| 360 by 740: every button is at least 44 pixels, on the screen and not covered | chromium, webkit | passed | 2.7 / 2.9 s |
| 360 by 740: the menu reaches everything the bar has no room for | chromium, webkit | passed | 8.2 / 6.4 s |
| 360 by 740: tap, double tap, drag with inertia, and a finger stops the glide | chromium, webkit | passed | 5.3 / 5.5 s |
| 360 by 740: a pinch zooms around the fingers, goes over into a drag, and a third finger does no harm | chromium, webkit | passed | 1.5 / 1.6 s |
| 360 by 740: searching with the keyboard up, and stepping through the results after | chromium, webkit | passed | 2.9 / 3.5 s |
| 360 by 740: typing in the source with the keyboard up, and finding a mistake | chromium, webkit | passed | 0.8 / 1.5 s |
| 360 by 740: a phone without WebGL 2, or without WebAssembly, gets a clear message | chromium, webkit | passed | 0.8 / 2.5 s |
| 390 by 844: every button is at least 44 pixels, on the screen and not covered | chromium, webkit | passed | 2.4 / 3.0 s |
| 390 by 844: the menu reaches everything the bar has no room for | chromium, webkit | passed | 7.8 / 6.2 s |
| 390 by 844: tap, double tap, drag with inertia, and a finger stops the glide | chromium, webkit | passed | 5.2 / 4.7 s |
| 390 by 844: a pinch zooms around the fingers, goes over into a drag, and a third finger does no harm | chromium, webkit | passed | 1.5 / 1.2 s |
| 390 by 844: searching with the keyboard up, and stepping through the results after | chromium, webkit | passed | 2.8 / 2.9 s |
| 390 by 844: typing in the source with the keyboard up, and finding a mistake | chromium, webkit | passed | 0.8 / 1.1 s |
| 390 by 844: a phone without WebGL 2, or without WebAssembly, gets a clear message | chromium, webkit | passed | 0.7 / 1.7 s |
| 844 by 390: every button is at least 44 pixels, on the screen and not covered | chromium, webkit | passed | 2.3 / 2.4 s |
| 844 by 390: the menu reaches everything the bar has no room for | chromium, webkit | passed | 6.3 / 4.8 s |
| 844 by 390: tap, double tap, drag with inertia, and a finger stops the glide | chromium, webkit | passed | 4.8 / 4.8 s |
| 844 by 390: a pinch zooms around the fingers, goes over into a drag, and a third finger does no harm | chromium, webkit | passed | 1.5 / 1.2 s |
| 844 by 390: searching with the keyboard up, and stepping through the results after | chromium, webkit | passed | 2.4 / 2.6 s |
| 844 by 390: typing in the source with the keyboard up, and finding a mistake | chromium, webkit | passed | 0.8 / 1.0 s |
| 844 by 390: a phone without WebGL 2, or without WebAssembly, gets a clear message | chromium, webkit | passed | 1.5 / 1.9 s |
| sheets: the details follow a finger, spring back, grow with a long value and leave when thrown down | chromium, webkit | passed | 4.8 / 3.8 s |
| sheets: the menu is pulled down, or left with a tap beside it | chromium, webkit | passed | 4.7 / 3.1 s |
| sheets: turning the phone keeps the selection in view | chromium, webkit | passed | 2.8 / 2.8 s |
| sheets: a long path shows its end, also after the phone was turned | chromium, webkit | passed | 2.4 / 2.3 s |
| sheets: double tap on empty ground zooms in, a tap near the round button folds | chromium, webkit | passed | 2.8 / 2.6 s |
| sheets: the room for the notch and the home bar is kept free | chromium, webkit | passed | 2.6 / 2.7 s |
| a large screen: the overview leaves when the whole map is in view and comes back when a part is not | chromium, webkit | passed | 3.6 / 3.4 s |
| a large screen: the overview stays under the hand that moves it | chromium, webkit | passed | 2.2 / 2.0 s |
| a large screen: with reduced motion the overview comes and goes at once | chromium, webkit | passed | 0.8 / 0.9 s |
| a large screen: the bar is as it was, and the menu of small screens is not there | chromium, webkit | passed | 0.8 / 1.0 s |
| a tablet: has the whole bar, and undo in the menu | chromium, webkit | passed | 1.6 / 1.8 s |
| less motion: the sheets are there at once | chromium, webkit | passed | 0.7 / 1.0 s |
| room in the bar: what was typed can be read, and nothing lies on anything else | chromium, webkit | passed | 11.3 / 8.7 s |
| editing on a phone on its side: a long text leaves Cancel and Done in view, with and without the keyboard | chromium, webkit | passed | 1.8 / 2.0 s |
| editing on a phone on its side: a refused value says so above the keyboard | chromium, webkit | passed | 1.9 / 2.1 s |
| 195 by 422, a phone with the page enlarged: every control is on the screen | chromium, webkit | passed | 4.7 / 5.1 s |
| 240 by 520, a phone with the page enlarged: every control is on the screen | chromium, webkit | passed | 4.7 / 4.9 s |
| a tablet, on its side and upright: a long path stays inside the details | chromium, webkit | passed | 1.6 / 1.9 s |
| turning: a small menu leaves with its button | chromium, webkit | passed | 1.4 / 1.7 s |
| a broken file fits the screen, and the mark is in view | chromium, webkit | passed | 1.1 / 1.1 s |
| the menu says when changes are not saved | chromium, webkit | passed | 3.3 / 3.9 s |
| what lies under the open source cannot be reached | chromium, webkit | passed | 2.0 / 3.0 s |
| a broken file says so when the source was open before | chromium, webkit | passed | 2.3 / 3.0 s |

### ui/together.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| on a tablet: a message does not cover the head of a tool | chromium | passed | 2.1 s |
| a result of jq does not replace unsaved changes without a question | chromium | passed | 2.2 s |
| what stands in an open field is stored before something else takes its place | chromium | passed | 4.4 s |
| keys work after a choice in a panel, and the focus stays in the panel | chromium, firefox, webkit | passed | 2.3 / 2.3 / 9.0 s |
| a file that was stopped is gone, also when the open one is read in another way | chromium | passed | 3.3 s |
| a letter typed a moment before another file opens belongs to the old one | chromium | passed | 1.0 s |
| long messages of jq do not hold up the page | chromium | passed | 3.7 s |
| the bottom line keeps its buttons, and a table without room has two lines above it | chromium | passed | 1.7 s |
| tools go on with the next file, and say what became of a second one | chromium | passed | 4.1 s |
| a comparison shows where long texts differ, keeps its options in sight, and gives sizes honestly | chromium | passed | 1.2 s |
| the list of keys has those of tools and views | chromium | passed | 0.9 s |
| on a phone the way back names the view, and fields for choices are high enough | chromium, firefox, webkit | passed | 5.5 / 4.8 / 5.4 s |

### ui/types.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| types appear with their colours, follow the choices, and are copied and saved whole | chromium, firefox, webkit | passed | 1.5 / 1.6 / 1.9 s |
| the selected value is followed, and a change of the document is told | chromium | passed | 2.5 s |
| a million values: the page stays awake, and the work can be stopped | chromium | passed | 2.9 s |
| on a phone everything is in reach | chromium | passed | 2.6 s |

### ui/views.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| the tree folds, moves with the keys, edits and undoes, and keeps its state over a look at the map | chromium, firefox, webkit | passed | 1.7 / 1.5 / 1.7 s |
| the table sorts, filters and edits without changing what nobody touched | chromium, firefox, webkit | passed | 2.7 / 2.3 / 2.3 s |
| a double click counts when the row is drawn again between press and release | chromium, firefox, webkit | passed | 1.0 / 1.1 / 1.0 s |
| the table follows the selected value and search, into other lists and back | chromium | passed | 2.6 s |
| the table is worked by keys alone, and reads out where it is | chromium | passed | 1.3 s |
| typing in the source reaches both, also when values move and while it is broken | chromium | passed | 1.8 s |
| marks of a tool are seen in the tree and the table, also from outside a closed branch | chromium | passed | 1.4 s |
| hundreds of thousands of rows and thousands of columns are only made where one looks | chromium | passed | 2.8 s |
| columns get wider by hand, and a repeated key has a column of its own | chromium | passed | 1.2 s |
| both are good on a phone: large targets, taps and the details | chromium | passed | 4.9 s |

### ui/xml.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| random files are read as the parser of the browser reads them, and broken ones refused alike | chromium | passed | 2.5 s |
| an XML file opens, tells what is not on the map, and keeps everything but what is edited | chromium, firefox, webkit | passed | 1.6 / 1.6 / 1.6 s |
| a change to how a file is built is saved after a word about what gets lost | chromium | passed | 1.7 s |
| JSON is saved as XML, and what XML cannot say is told before | chromium | passed | 1.3 s |
| a broken XML file shows the line and the reason, and an entity bomb is refused | chromium | passed | 0.5 s |
| a large XML file can be stopped, moves the map meanwhile, and is saved as it was | chromium | passed | 14.7 s |
| on a phone the notes about XML are in the menu | chromium | passed | 1.5 s |

### ui/yaml.spec.js

| Test | Where | Result | Time |
|---|---|---|---|
| a YAML file opens, tells what JSON lacks, and is saved as YAML again | chromium, firefox, webkit | passed | 2.0 / 2.3 / 2.0 s |
| JSON is saved as YAML, and what YAML does not allow is said before | chromium | passed | 1.7 s |
| a broken YAML file shows the line and the reason, and one made to explode is refused | chromium | passed | 0.8 s |
| while a large YAML file is read the map moves, and it can be stopped | chromium | passed | 14.2 s |
| on a phone the notes about YAML are in the menu | chromium | passed | 1.6 s |
