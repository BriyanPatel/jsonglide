## JSON Lines

`tests/e2e/core/json-lines.spec.js` makes random files with a fixed seed: good and broken lines, blank ones, both line ends, a byte order mark, and edits. It compares items, wrong lines, saved text and the JSON list with what `JSON.parse` says about each line alone. `tests/e2e/ui/json-lines.spec.js` goes through the page, with a file of 300,000 lines and on a phone.

Faults found while this was made, all mended:

| Fault | Found by |
|---|---|
| A file whose first line is a complete value was refused as JSON before the other lines were looked at | `core/lines_tests.blood` |
| With many broken lines, each row of the source looked through all of them, and the panel stayed empty | looking at a file of 500,000 lines |
| The button for broken lines in the menu of a phone did nothing | looking at the page on a phone screen |

Not tried: JSON Lines above 85 MB, one line of many megabytes in the page, stopping a long save as a list, real phones, screen readers.
