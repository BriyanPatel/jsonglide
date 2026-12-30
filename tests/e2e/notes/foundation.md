## Tools, formats and views: what they share

`tests/e2e/ui/foundation.spec.js` runs against two more pages that `tests/e2e/setup.js` builds: one with the small tool, format, view and Blood package of `examples/`, and one with none at all. The second one shows that an empty registry leaves no trace.

Faults these tests found while this was made, all mended:

| Fault | Test that shows it |
|---|---|
| In a page on disk, the worker of Safari could not start a part or read a packed one | a file of another format opens as JSON and says so; the menu of tools works with keys … (WebKit) |
| With two exports in one line, a module got `undefined` for the second name without a word | the build refuses a description that would clash or weigh too much |

Not tried: another program around the page, such as an editor. The handle for it was called from a script inside the page.
