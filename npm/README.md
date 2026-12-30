# jsonglide

> **Beta.** JSONGlide is new and not stable yet. Keep a copy of the files you edit, and please [report what goes wrong](https://github.com/BriyanPatel/jsonglide/issues).

Opens a JSON file as a map in your browser. Made for large files.

```sh
npx jsonglide data.json
```

It opens JSON, JSON Lines, CSV, YAML and XML. You see the whole file from above, and can zoom in until you read every value. Search, edit, compare two files, check the data, filter with jq, make types, or look at it as a tree or a table. Save it in any of these formats, or as a PNG or SVG picture. The page is [JSONGlide](https://jsonglide.keyframery.com), and it comes with this package.

The file never leaves your computer. The command fetches nothing from the internet, and the page is not allowed to.

## More ways to use it

```sh
cat data.json | npx jsonglide
curl -fsSL https://example.com/data.json | npx jsonglide
npx jsonglide table.csv        # also .jsonl, .yaml and .xml
npx jsonglide                  # without a file, to drop or paste one
```

| Option | |
|---|---|
| `--port <number>` | use this port instead of a free one |
| `--no-open` | only print the address |
| `--version`, `-v` | print the version |
| `--help`, `-h` | print the help |

The command ends a few seconds after you close the tab or leave the page for another one, or at once with Ctrl+C. To see the map again, run it again. Reloading the tab reads the file again, so you see what is in it now. Changes you make on the map are not written into your file: save them from the page.

Over SSH no browser is opened. Use a fixed port, forward it, and open the printed address on your own computer:

```sh
ssh -L 48627:127.0.0.1:48627 server
npx jsonglide --port 48627 data.json     # on the server
```

With `--port`, choose a number that no other local site has used in this browser. Such a site can leave a service worker behind, and that could read what is later opened on the same port.

## Limits

- Files up to 400 MB. Such a file can need more than 2 GB of memory in the browser. Piped data is also kept in the memory of the command.
- Needs Node 20 or newer, and a browser with WebGL 2.
- PowerShell can change text on its way through a pipe. On Windows, save to a file first: `curl.exe -fsSL -o download.json "https://example.com/data.json"`, then `npx jsonglide download.json`.
- The page forgets your choice of theme between runs, unless you use the same `--port`.
- Tested on macOS, in Chromium, Firefox and WebKit. Windows and Linux have not been tried yet.

## How it keeps the file private

A small server runs while the tab is open. It listens on 127.0.0.1 only and gives out four things: the page, the app in it, your file, and a stream that tells when the tab is closed. Its address holds a long random part, new on every run. Requests under another host name are refused, so other websites cannot reach it. The browser is started with a second address that works only once, because other users of the computer can see how programs were started.

## Working on it

```sh
npm run take-app        # copies the built app, its notices and the licence from the folder above
npm test                # the browser tests are skipped when Playwright is not there
```

Publishing takes the app over once more and runs the tests, so build the app first.

## Licence

[MIT](LICENSE). The fonts and libraries in the page keep their own licences, see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
