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
