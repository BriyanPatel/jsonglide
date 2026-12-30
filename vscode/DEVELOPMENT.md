# Working on the extension

```sh
npm ci --ignore-scripts
node scripts/take-page.mjs ../main/dist/index.html   # takes over a finished page and notes its SHA-256 in app/taken.json
npm test                                             # unit tests, then VS Code for the web without a window
node test/web/run.mjs --browser firefox              # the main path in another browser, also webkit
node scripts/pictures.mjs                            # the pictures of README.md
npm run package                                      # build/jsonglide-<version>.vsix, and a look at what is in it
```

The first test run downloads VS Code for the web into `.vscode-test-web`. Set `VSCODE_COMMIT` to test another version. 1.90.0, the oldest one the extension accepts, is `89de5a8d4d6205e5b11647eb6a74844ca23d2573`. Its welcome page loads two pictures, which the tests then report as requests of the map. The tests need the browsers of Playwright 1.63.

In the Firefox of Playwright, VS Code 1.151 shows every webview after the first one blank, also one without any code of this extension. So run one test at a time there: `--browser firefox --only "an edit on the map"`, then `--only "from a value"`.

## Where things are

- `app/index.html` is the finished page of JSONGlide, byte for byte. It is never edited here.
- `src/wrap.js` puts the script and style of `page/` around it when a map opens, with a stricter policy and a nonce.
- `page/start.js` runs in the page. It uses the handle `atlas.host` and watches the messages between the page and its worker. When a new page changes one of them, `npm test` shows it.
- `page/sync.js` decides what goes where when the text and the map change. It knows neither VS Code nor the page.
- `src/link.js` is a map of a document, `src/large.js` a map of a file above 50 MB, `src/view.js` the webview of both, `src/pieces.js` carries large data between the two sides.
- `src/node.js` is the desktop, `src/web.js` the browser. They differ only in how a file is read.

## What the tests do not reach

VS Code for the web starts no extensions here when it is started as a restricted workspace, so that is not tested. The extension only says in `package.json` that it supports it. The desktop is tested against a stand-in for VS Code, see `test/unit/parts.test.js`.

## Before it is published

The pictures in README.md have relative addresses. The Marketplace needs full ones: put the pictures where everybody can see them and give `vsce` their address with `--baseImagesUrl`.
