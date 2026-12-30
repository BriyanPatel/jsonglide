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
