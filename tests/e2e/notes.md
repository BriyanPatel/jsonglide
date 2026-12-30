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
