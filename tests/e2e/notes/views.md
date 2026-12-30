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
