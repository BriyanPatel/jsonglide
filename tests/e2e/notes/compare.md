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
