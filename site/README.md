# The JSONGlide landing page

A static page made with [Vite](https://vite.dev) and plain TypeScript. It has no runtime packages. It is made for https://jsonglide.keyframery.com, with the app at `/app/`.

## Run it

You need Node 22 or newer and the built app at `../dist/index.html` (`sh scripts/build.sh` in the project folder).

```sh
npm ci --ignore-scripts
npm run dev        # http://127.0.0.1:5190/
```

## Build it

```sh
npm run build      # checks the numbers and writes dist/
npm run preview    # http://127.0.0.1:5191/
npm run build:release   # the same, but fails while a number is still a draft
```

## Check it

```sh
npm run check:types
npm run check:numbers   # fails while a number is still a draft
npm run check:page      # needs a build. Opens it in Chromium, Firefox and WebKit, then frame times and weight
npm run check:google    # needs a build and the network. See "Counting visits"
```

`check:page -- chromium --no-speed --no-weight` runs one browser and nothing else, so each browser can run in its own terminal. `--only=words` runs the checks whose name fits. Measure frame times alone, with `check:page -- chromium --speed`.

`check:page` uses [Playwright](https://playwright.dev). If its browsers are missing, `npx playwright install` gets them.

## Where things are

| Path | What it is |
|---|---|
| `index.html`, `404.html` | The frame of the page with the opening, and the page for a wrong address |
| `parts/<name>.html` | The words of each section. Numbers are written as `{{name}}` |
| `src/parts/<name>.css`, `src/parts/<name>.ts` | How that section looks, and what it does. The code is loaded when the section comes near |
| `src/look.css` | What all sections share: colours, type, buttons, rows and the lit object `<x-lit>` |
| `src/roads.ts` | The line from section to section, between `data-road-out` and `data-road-in` |
| `src/stage/` | The moving opening: `world.ts` has the places and cards, `gl.ts` draws, `page.ts` joins it to the scroll |
| `src/numbers.json` | Every number and every claim that can age, with source and status |
| `src/title.json` | The title, the line under it and the browser title. The only place where they are written |
| `src/features.json` | What the app can do and can't do yet, the questions, the terminal, VS Code and the film, with a switch for each |
| `src/analytics.json`, `src/analytics.ts`, `count.html` | Counting visits, and asking first where that is needed |
| `privacy/index.html` | The privacy note |
| `src/engine.ts` | Starts the app's engine for the two live maps |
| `src/sample.js` | Makes `lights.json`, the invented file on the map |
| `scripts/prepare.mjs` | Takes the engine out of the built app |
| `scripts/page.mjs`, `scripts/features.mjs` | Put the sections, the pictures and the words together |
| `scripts/pictures.mjs`, `scripts/feature-pictures.mjs` | Photograph the app for "What it can do". `app-pictures.mjs` uses its tools, `app-samples.mjs` has the invented files |
| `stage3d/` | Makes the cards and pictures of the opening, the pictures for reduced motion and `public/social.png` (`stills.mjs`) |
| `scripts/film.mjs` | Makes the finished film ready for the page |
| `scripts/serve.mjs` | The test server. It follows the headers and redirects of `netlify.toml` |
| `netlify.toml` | The folder to publish, caching and security headers, and the countries where the page asks first |

## Publish it on Netlify

`netlify.toml` names the folder to publish and the headers. The app's core can only be built on a Mac with Apple silicon, so build there and send the finished folder:

```sh
npm run build:release
netlify deploy --no-build --dir=dist          # a preview address
netlify deploy --no-build --dir=dist --prod   # https://jsonglide.keyframery.com
```

Run this inside `site/`, so that `netlify.toml` is found. Dropping the folder on Netlify's website would leave the headers and the redirects out. The page then asks everybody before it counts.

Files in `/assets/` have a hash in their name and are kept by browsers for a year. Pages are asked for again each time. The content policies are inside the pages: the build writes one for the landing page with the hashes of its scripts, and the app keeps its own strict one. The headers do not touch them.

## Moving and still

The opening moves with the scroll and needs WebGL 2. With reduced motion, data saving, a very low window or no JavaScript, and when the stage cannot start, finished pictures stand there with the same words. The script at the top of `index.html` decides. The other sections are moved by the scroll itself, with CSS timelines. Browsers without them show each scene in a finished state.

## Switching on the film

```sh
npm run film -- /path/to/final.mp4     # writes public/film/jsonglide-film.mp4 and its poster. --poster=39.5 picks the second
```

Then set `film` under `works` in `src/features.json` to `true` and build. "Watch the film" appears beside the buttons of the opening. The film is loaded only when somebody asks for it. The build stops if a file is missing. If somebody speaks in the film, put a `.vtt` file into `public/film/` and name it in `captions`.

## The engine is the app's

`scripts/prepare.mjs` reads the app and takes out the worker, the core, the colours and the policy. It adds a few things to its copy of the worker, such as larger test files and a clock. If the app changes so that one of these no longer fits, the build stops and names it. Nothing in the app is changed.

The page keeps its own copy of the app in `app-copy/`. To take over a new build of the app, run one command:

```sh
JSONGLIDE_APP=/path/to/jsonglide npm run take-app
```

The folder is the project with the finished `dist/index.html` in it. Without `JSONGLIDE_APP` it is the folder above this one. The command copies the app and its licences, counts the lines per language, works out the size and the checked numbers, takes every picture of the app again in both themes, and builds the page. While it takes the pictures it uses each tool and waits for the words the page counts on. It stops if the app does not do something the page says.

## Features and their switches

`src/features.json` holds the texts of the two features in the opening, "What it can do", "What it can't do yet", the questions, and the terminal and VS Code parts. Each feature has a switch under `works`. The build stops when a feature is on and the app in `app-copy/` does not have it.

`vscode` and `npx` are for the extension and the command. Set one to `false` if it is not published when the page goes live. Its part then leaves the page and nothing else changes.

The pictures of the app are made by `scripts/app-pictures.mjs` with the files from `scripts/app-samples.mjs`. The two pictures of VS Code, `src/pictures/editor-light.avif` and `editor-dark.avif`, come from the extension: run `node scripts/pictures.mjs <folder>` there, then turn `map-light.png` and `map-dark.png` into AVIF with ffmpeg (`-c:v libsvtav1 -crf 33 -svtav1-params scm=0`). Without `scm=0` some versions of the encoder never finish on pictures of text.

## Counting visits

Google Analytics runs on the landing page only, and only on the real address. In the EU, Iceland, Liechtenstein, Norway, the UK and Switzerland the page asks first. Elsewhere it counts by itself and can be switched off at its foot and on the privacy page. `/region` answers one word, `ask` or `count`; Netlify picks it by country with the redirects in `netlify.toml`. No clear answer means `ask`. A stored answer always wins, and Global Privacy Control means no. The ID, the address and the domain that shares the visitor cookie are in `src/analytics.json`. An empty `measurementId` removes the notice, the counter and the text about it. The app has none of this.

`npm run check:page` tests it with a stand-in for Google's script. `npm run check:google` uses the real one: it downloads the public script, but answers every request of the browsers itself, so no visit is counted. It proves that one visitor has the same number here and on keyframery.com, in both orders. Run it before a release and after changing `count.html` or `src/analytics.ts`. If it fails without a change here, Google has changed its script.

After publishing, two things need a look, because no test can show them. Open `/region` from a country on the list and from one that is not (a VPN is enough). Then visit the page once and look at the Realtime report.

## Changing a number

Edit `src/numbers.json`. `value` is what the page shows. `lines` drives the bar in "How it is built", so change them together. Set `status` to `final` once a number is final. `checked` numbers are worked out again at each build, and `node scripts/numbers.mjs --write` updates them.

## Licences

The page is MIT, like the app. The letters are Zalando Sans and Spline Sans Mono, both under the SIL Open Font License 1.1, see `public/font-licences.txt`. The Zalando file holds only the letters this page needs. The licence reserves the name for the original, so ours is called JSONGlide Text.
