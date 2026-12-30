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
