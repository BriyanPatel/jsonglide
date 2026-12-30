# JSONGlide against JSON Crack

Measured on 30 December 2026. All tables are made from the raw results in `bench/results` by `node bench/summary.mjs`. A number stands for the median. The smallest and the largest run are in brackets.

The measured builds carried the working name JSON Atlas. They were made on the morning of that day and read only JSON. The version for phones, the other formats and the tools came later, and were not measured again.

## In short

- With 1,000 nodes, the complete map is on the screen after 0.12 seconds in JSONGlide and after 4.7 seconds in JSON Crack.
- JSON Crack stops at 1,200 nodes on purpose. With that limit raised, it opened 1,580 nodes of one kind of file and 2,500 of a simpler kind. Above that its layout failed or the tab crashed. JSONGlide opened every test file up to 3.8 million nodes.
- Moving the whole map runs at about 60 frames a second in JSONGlide up to the largest file tried for this, 122,000 nodes. JSON Crack does the same with 100 nodes and falls to about 21 with 1,000. At reading size and up to 1,000 nodes, both are equally smooth.
- JSONGlide uses less memory in total, but more in the graphics process on most files.
- Most of this comes from the design, not from the language. The same reading and layout in plain JavaScript would add 35 ms at most to these times, so it would also win. Blood makes the reading and layout of large files about twice as fast as the same steps in JavaScript, and of small files no faster than simple JavaScript.

## What was compared

- **JSONGlide**: `dist/index.html` of this project, as built by `scripts/build.sh`.
- **JSON Crack**: [AykutSarac/jsoncrack.com](https://github.com/AykutSarac/jsoncrack.com) at commit `bf642ce` of 13 December 2026, built for production and served from this machine. Its `/editor` page is used, the one a visitor gets. As it comes, it refuses files above 1,200 nodes.
- **JSON Crack, limit raised**: the same code with `NEXT_PUBLIC_NODE_LIMIT=1000000000`. Nothing else is changed. For files below 1,200 nodes the two builds do the same, so there it was not run twice.

Machine: Apple M5 with 10 cores and 16 GB, macOS 27.2, on mains power. Google Chrome 159 with a normal window, not headless. The page is 1440 by 900 points at double resolution. The screen shows 60 pictures a second. The screen was locked during part of the runs. Chrome still showed 238 to 240 pictures in four seconds then.

### The files

| File | What it is | Size | Nodes in JSON Crack | Cards in JSONGlide |
|---|---|---|---|---|
| shop-100 | generated orders of a shop | 10 KB | 100 | 102 |
| cars | [vega-datasets](https://github.com/vega/vega-datasets) | 100 KB | 407 | 407 |
| shop-1000 | generated | 102 KB | 1,000 | 1,002 |
| shop-1500 | generated | 154 KB | 1,500 | 1,501 |
| movies | vega-datasets | 1.4 MB | 3,202 | 3,202 |
| shop-10000 | generated | 1.0 MB | 10,000 | 10,002 |
| citm_catalog | [nativejson-benchmark](https://github.com/miloyip/nativejson-benchmark) | 1.7 MB | 12,101 | 12,691 |
| shop-50000 | generated | 5.2 MB | 50,000 | 50,001 |
| shop-100000 | generated | 10.3 MB | 100,000 | 100,002 |
| github-api | [GitHub's description of its API](https://github.com/github/rest-api-description) | 14.7 MB | 121,911 | 98,301 |

A node is what JSON Crack calls a node: an object, or one item of a list of simple values. JSONGlide makes one card for each object and one for each list that is not empty. The counts are close, except for files with many short lists. `bench/setup.sh` pins every public file by commit and SHA-256.

### How it was done

- Each run is a new Chrome with an empty profile. Five runs for each file and product. Another product goes first in each round.
- Before a run, the script waits until less than a quarter of the processor is busy. It was 4 to 17% in practice.
- Both get the same file by the same drop on the page, and the same mouse and wheel events.
- JSON Crack loads its text editor from unpkg.com. Here the same version comes from the local disk, so no network time is in the numbers.
- The times of pictures come from Chrome's own record of what the display showed (`Display::FrameDisplayed`), not from timers in the page.

## Time from dropping the file to the complete map

The clock starts when the file is dropped. For JSON Crack it stops when all nodes are in the page, its spinner is gone and its canvas has faded in. For JSONGlide it stops when a picture was shown with all boxes and no word still missing. So the map is really on the screen before the clock stops. A film of the page shows that the clock is a little late for JSON Crack, by about 0.03 to 0.12 seconds: see "Checks" below.

JSON Crack waits 400 ms after a change before it starts, on purpose, because people type in its editor. That wait is in its numbers.

<!-- table open -->
| File, nodes | JSONGlide | JSON Crack | JSON Crack, limit raised |
|---|---|---|---|
| shop-100, 100 | 256 ms (256 to 257) | 706 ms (690 to 707) | same as default |
| cars, 407 | 39 ms (39 to 40) | 956 ms (940 ms to 1.1 s) | same as default |
| shop-1000, 1,000 | 123 ms (123 to 124) | 4.7 s (4.6 to 4.7) | same as default |
| shop-1500, 1,500 | 123 ms (123 to 124) | refused: too large (5 of 5) | 9.0 s (8.9 to 9.1) |
| movies, 3,202 | 39 ms (39 to 40) | refused: too large (5 of 5) | layout error, no map (5 of 5) |
| shop-10000, 10,000 | 123 ms (123 to 124) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| citm_catalog, 12,101 | 124 ms (123 to 124) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-50000, 50,000 | 140 ms (139 to 141) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-100000, 100,000 | 157 ms (156 to 173) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
| github-api, 121,911 | 223 ms (206 to 223) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
<!-- end -->

JSONGlide opens with a short camera movement. Its map can be used from the first picture. It stands still after about 0.3 seconds:

<!-- table open-first -->
| File, nodes | first picture with a map | complete map | camera at rest |
|---|---|---|---|
| shop-100, 100 | 39 ms (23 to 40) | 256 ms (256 to 257) | 290 ms (290 to 291) |
| cars, 407 | 39 ms (39 to 40) | 39 ms (39 to 40) | 290 ms (290 to 291) |
| shop-1000, 1,000 | 39 ms (39 to 40) | 123 ms (123 to 124) | 290 ms (290 to 291) |
| shop-1500, 1,500 | 39 ms (24 to 40) | 123 ms (123 to 124) | 290 ms (290 to 291) |
| movies, 3,202 | 39 ms (39 to 40) | 39 ms (39 to 40) | 290 ms (290 to 307) |
| shop-10000, 10,000 | 39 ms (39 to 40) | 123 ms (123 to 124) | 290 ms (290 to 291) |
| citm_catalog, 12,101 | 40 ms (39 to 40) | 124 ms (123 to 124) | 291 ms (290 to 291) |
| shop-50000, 50,000 | 39 ms (39 to 40) | 140 ms (139 to 141) | 306 ms (306 to 307) |
| shop-100000, 100,000 | 90 ms (90 to 91) | 157 ms (156 to 173) | 307 ms (306 to 323) |
| github-api, 121,911 | 90 ms (89 to 90) | 223 ms (206 to 223) | 306 ms (306 to 323) |
<!-- end -->

A small file takes longer to complete than cars.json because the map is closer and has readable words, and each new word fades in.

What is on the screen is not the same. JSON Crack draws all text at every zoom, even when it is a grey thread that nobody can read. JSONGlide draws lines or blocks when the text would be too small. This is a large part of why it is faster, and it is a choice in the design, not a trick of the clock.

### Without the text editor of JSON Crack

Its `/widget` page draws only the graph. It shows how much of the time belongs to the graph itself.

<!-- table widget -->
| File, nodes | JSON Crack, editor page | JSON Crack, graph only | JSONGlide |
|---|---|---|---|
| cars, 407 | 956 ms (940 ms to 1.1 s) | 924 ms (908 ms to 1.1 s) | 39 ms (39 to 40) |
| shop-1000, 1,000 | 4.7 s (4.6 to 4.7) | 4.6 s (4.5 to 4.6) | 123 ms (123 to 124) |
| shop-1500, 1,500 | 9.0 s (8.9 to 9.1) | 8.7 s (8.6 to 8.8) | 123 ms (123 to 124) |
<!-- end -->

## Moving the map

Each movement lasts four seconds and follows the clock, so a slow page has to cover the same distance. The mouse sends something new every 8 ms. "Gap" is the time between two pictures. 16.7 ms is the best this screen can do. "Dropped" is the share of screen beats without a new picture. It also counts a picture that came one beat late together with the next one.

### The whole map

Zoom from the whole map to four times that and back, twice. Then drag it around.

<!-- table frames -->
| File, nodes | Product | Zoom: frames a second | median / 95% gap | dropped | Pan: frames a second | median / 95% gap | dropped |
|---|---|---|---|---|---|---|---|
| shop-100, 100 | JSONGlide | 60 | 16.7 / 16.7 ms | 2.5% (0.8 to 2.5) | 60 | 16.7 / 16.7 ms | 0.8% (0.4 to 1.2) |
| shop-100, 100 | JSON Crack | 59 | 16.7 / 16.7 ms | 2.5% (1.7 to 5.2) | 59 | 16.7 / 16.7 ms | 2.1% (1.7 to 2.5) |
| cars, 407 | JSONGlide | 60 | 16.7 / 16.7 ms | 1.7% (1.2 to 2.1) | 60 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.2) |
| cars, 407 | JSON Crack | 38 | 16.7 / 50.0 ms | 39% (33 to 43) | 22 | 50.0 / 50.0 ms | 64% (46 to 65) |
| shop-1000, 1,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 0.8% (0.8 to 2.5) | 60 | 16.7 / 16.7 ms | 1.2% (0.4 to 1.2) |
| shop-1000, 1,000 | JSON Crack | 26 | 33.3 / 83.3 ms | 57% (55 to 60) | 17 | 66.7 / 83.3 ms | 72% (72 to 73) |
| shop-1500, 1,500 | JSONGlide | 60 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.2) | 60 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.2) |
| shop-1500, 1,500 | JSON Crack, limit raised | 15 | 66.7 / 116.8 ms | 76% (73 to 77) | 11 | 100.0 / 133.3 ms | 82% (81 to 83) |
| movies, 3,202 | JSONGlide | 59 | 16.7 / 16.7 ms | 0.8% (0.8 to 1.2) | 60 | 16.7 / 16.7 ms | 1.2% (0.0 to 1.7) |
| shop-10000, 10,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.2) | 60 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.2) |
| citm_catalog, 12,101 | JSONGlide | 60 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.7) | 59 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.2) |
| shop-50000, 50,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 0.4% (0.0 to 4.4) | 60 | 16.7 / 33.3 ms | 8.1% (0.0 to 11) |
| shop-100000, 100,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 0.0% (0.0 to 4.0) | 60 | 16.7 / 33.3 ms | 6.3% (0.8 to 11) |
| github-api, 121,911 | JSONGlide | 60 | 16.7 / 33.3 ms | 5.9% (0.8 to 10) | 60 | 16.7 / 33.3 ms | 8.1% (6.0 to 11) |
<!-- end -->

### At reading size

At 100%, at a search result, with cards in view. Zoom out to a quarter and back, twice. Then drag.

<!-- table frames-near -->
| File, nodes | Product | Zoom: frames a second | median / 95% gap | dropped | Pan: frames a second | median / 95% gap | dropped |
|---|---|---|---|---|---|---|---|
| shop-100, 100 | JSONGlide | 60 | 16.7 / 16.7 ms | 1.7% (0.8 to 3.3) | 60 | 16.7 / 16.7 ms | 0.8% (0.8 to 1.7) |
| shop-100, 100 | JSON Crack | 60 | 16.7 / 16.7 ms | 2.1% (1.2 to 3.6) | 59 | 16.7 / 33.3 ms | 15% (1.7 to 17) |
| cars, 407 | JSONGlide | 60 | 16.7 / 16.7 ms | 2.9% (0.8 to 4.0) | 60 | 16.7 / 16.7 ms | 1.2% |
| cars, 407 | JSON Crack | 60 | 16.7 / 16.7 ms | 0.0% (0.0 to 0.8) | 59 | 16.7 / 16.7 ms | 1.2% (0.8 to 1.7) |
| shop-1000, 1,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 0.8% (0.8 to 3.3) | 60 | 16.7 / 16.7 ms | 0.8% (0.8 to 1.7) |
| shop-1000, 1,000 | JSON Crack | 60 | 16.7 / 16.7 ms | 3.3% (0.8 to 5.9) | 59 | 16.7 / 16.7 ms | 2.1% (1.2 to 2.9) |
| shop-1500, 1,500 | JSONGlide | 60 | 16.7 / 16.7 ms | 4.0% (0.8 to 4.8) | 60 | 16.7 / 16.7 ms | 0.8% (0.8 to 1.2) |
| shop-1500, 1,500 | JSON Crack, limit raised | 60 | 16.7 / 33.3 ms | 7.0% (5.5 to 8.9) | 30 | 33.3 / 33.3 ms | 49% (47 to 50) |
| movies, 3,202 | JSONGlide | 60 | 16.7 / 16.7 ms | 0.8% (0.8 to 4.0) | 60 | 16.7 / 16.7 ms | 1.2% |
| shop-10000, 10,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 2.1% (0.8 to 4.0) | 60 | 16.7 / 16.7 ms | 0.8% |
| citm_catalog, 12,101 | JSONGlide | 60 | 16.7 / 16.7 ms | 2.9% (1.7 to 3.6) | 60 | 16.7 / 16.7 ms | 0.8% |
| shop-50000, 50,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 2.5% (0.8 to 4.4) | 60 | 16.7 / 16.7 ms | 0.8% |
| shop-100000, 100,000 | JSONGlide | 60 | 16.7 / 16.7 ms | 3.3% (1.2 to 4.0) | 60 | 16.7 / 16.7 ms | 0.8% |
| github-api, 121,911 | JSONGlide | 60 | 16.7 / 16.7 ms | 3.6% (0.8 to 4.4) | 60 | 16.7 / 16.7 ms | 0.8% (0.8 to 1.2) |
<!-- end -->

In short: with the whole map in view, JSON Crack has to redraw every node, so it slows down as the file grows. At reading size it draws only a small part, and up to 1,000 nodes nobody could tell the two apart.

JSONGlide is not perfect either. When a map of 50,000 nodes or more is dragged as a whole, 6 to 8% of the screen beats have no new picture. The page still makes 60 pictures a second, but some come one beat late, together with the next one. The count of frames a second hides that. The range is wide: single runs had between 0 and 11%.

## Memory

What macOS counts for all processes of this Chrome after the file is open and unused memory was collected (`footprint`). Chrome itself is included.

<!-- table memory -->
| File, nodes | JSONGlide | JSON Crack | JSON Crack, limit raised |
|---|---|---|---|
| shop-100, 100 | 524 MB (508 to 540) | 615 MB (613 to 679) | same as default |
| cars, 407 | 437 MB (430 to 506) | 836 MB (833 to 880) | same as default |
| shop-1000, 1,000 | 520 MB (516 to 543) | 954 MB (950 to 979) | same as default |
| shop-1500, 1,500 | 527 MB (506 to 569) | refused: too large (5 of 5) | 1270 MB (1267 to 1309) |
| movies, 3,202 | 456 MB (450 to 475) | refused: too large (5 of 5) | layout error, no map (5 of 5) |
| shop-10000, 10,000 | 565 MB (534 to 577) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| citm_catalog, 12,101 | 542 MB (536 to 636) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-50000, 50,000 | 632 MB (617 to 695) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-100000, 100,000 | 690 MB (662 to 726) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
| github-api, 121,911 | 638 MB (625 to 648) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
<!-- end -->

The same without a file, and an empty page for comparison:

<!-- table memory-empty -->
| Product | All processes | of that the graphics process |
|---|---|---|
| an empty page | 190 MB (171 to 197) | 43 MB (43 to 49) |
| JSONGlide | 387 MB (352 to 443) | 210 MB (176 to 267) |
| JSON Crack | 590 MB (576 to 608) | 296 MB (285 to 316) |
| JSON Crack, limit raised | 591 MB (578 to 608) | 299 MB (286 to 313) |
<!-- end -->

What opening the file added:

<!-- table memory-added -->
| File, nodes | JSONGlide | JSON Crack | JSON Crack, limit raised |
|---|---|---|---|
| shop-100, 100 | 132 MB (96 to 151) | 23 MB (7 to 94) | same as default |
| cars, 407 | 54 MB (36 to 98) | 254 MB (247 to 293) | same as default |
| shop-1000, 1,000 | 141 MB (101 to 143) | 367 MB (360 to 402) | same as default |
| shop-1500, 1,500 | 143 MB (132 to 171) | refused: too large (5 of 5) | 678 MB (674 to 714) |
| movies, 3,202 | 73 MB (42 to 90) | refused: too large (5 of 5) | layout error, no map (5 of 5) |
| shop-10000, 10,000 | 171 MB (136 to 187) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| citm_catalog, 12,101 | 165 MB (127 to 226) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-50000, 50,000 | 254 MB (218 to 310) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-100000, 100,000 | 288 MB (245 to 349) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
| github-api, 121,911 | 248 MB (232 to 262) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
<!-- end -->

The part of the graphics process alone, with the file open. Here JSONGlide uses more on most files:

<!-- table memory-gpu -->
| File, nodes | JSONGlide | JSON Crack | JSON Crack, limit raised |
|---|---|---|---|
| shop-100, 100 | 288 MB (270 to 303) | 227 MB (226 to 287) | same as default |
| cars, 407 | 202 MB (194 to 263) | 252 MB (246 to 290) | same as default |
| shop-1000, 1,000 | 280 MB (278 to 300) | 225 MB (223 to 270) | same as default |
| shop-1500, 1,500 | 286 MB (282 to 328) | refused: too large (5 of 5) | 231 MB (223 to 266) |
| movies, 3,202 | 216 MB (211 to 234) | refused: too large (5 of 5) | layout error, no map (5 of 5) |
| shop-10000, 10,000 | 320 MB (289 to 331) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| citm_catalog, 12,101 | 297 MB (292 to 384) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-50000, 50,000 | 366 MB (352 to 425) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-100000, 100,000 | 395 MB (362 to 431) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
| github-api, 121,911 | 341 MB (323 to 347) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
<!-- end -->

## Search

From typing a word until the number of results is on the screen. Both products wait on purpose until you stop typing: JSONGlide 90 ms, JSON Crack 300 ms. Most of the difference is this wait. Both found the same number of results in every file that both opened. The camera of JSONGlide is still on its way to the first result when the count appears.

<!-- table search -->
| File, nodes | JSONGlide | JSON Crack | JSON Crack, limit raised |
|---|---|---|---|
| shop-100, 100 | 160 ms (141 to 165) | 367 ms (349 to 382) | same as default |
| cars, 407 | 160 ms (157 to 162) | 381 ms (377 to 416) | same as default |
| shop-1000, 1,000 | 159 ms (148 to 161) | 450 ms (391 to 466) | same as default |
| shop-1500, 1,500 | 163 ms (153 to 165) | refused: too large (5 of 5) | 396 ms (391 to 505) |
| movies, 3,202 | 160 ms (143 to 163) | refused: too large (5 of 5) | layout error, no map (5 of 5) |
| shop-10000, 10,000 | 159 ms (156 to 163) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| citm_catalog, 12,101 | 161 ms (157 to 164) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-50000, 50,000 | 149 ms (146 to 161) | refused: too large (5 of 5) | tab crashed (5 of 5) |
| shop-100000, 100,000 | 148 ms (147 to 162) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
| github-api, 121,911 | 164 ms (161 to 170) | refused: too large (5 of 5) | not open after 60 s (5 of 5) |
<!-- end -->

## Download

Everything a new visitor loads until the first file of their own is on the screen, compressed here in the same way for both.

<!-- table size -->
| Product | Files | Not compressed | gzip | brotli |
|---|---|---|---|---|
| JSONGlide | 1 | 736 KB | 347 KB | 256 KB |
| JSON Crack | 75 | 10.27 MB | 3.00 MB | 2.36 MB |
| JSON Crack without its text editor (Monaco) | 60 | 5.47 MB | 1.71 MB | 1.34 MB |
<!-- end -->

The row of JSONGlide is the build that was measured. The current one is larger, because of the menu for phones and the licence texts: 787 KB, 361 KB with gzip and 269 KB with brotli.

JSON Crack brings a full text editor with it. JSONGlide has a simpler source panel that cannot be typed in above 200 KB.

## The largest file within 60 seconds

<!-- table largest -->
| Product | File | Nodes | Size | Complete map |
|---|---|---|---|---|
| JSON Crack | generated | 1,200 | 0.12 MB | 6.4 s (6.2 to 6.5) |
| JSON Crack | generated | 1,201 | 0.12 MB | refused: too large (5 of 5) |
| JSON Crack, limit raised | generated | 1,580 | 0.16 MB | 10 s (9.9 to 10) |
| JSON Crack, limit raised | generated | 1,600 | 0.16 MB | 10 s (1 of 5); layout error, no map (4 of 5) |
| JSON Crack, limit raised | first records of movies.json | 2,500 | 1.00 MB | 7.8 s (7.7 to 8.1) |
| JSON Crack, limit raised | first records of movies.json | 2,700 | 1.08 MB | layout error, no map (5 of 5) |
| JSONGlide | generated | 1,000,000 | 103 MB | 473 ms (473 to 490) |
| JSONGlide | generated | 3,800,000 | 392 MB | 1.5 s (1.5 to 1.7) |
| JSONGlide | generated | 4,100,000 | 423 MB | refused: too large (5 of 5) |
<!-- end -->

The limit of JSON Crack with the raised setting depends on the shape of the data. The generated files are nested; the records of movies.json are one flat list. At 1,600 nodes it opened one time in five. At 100,000 nodes it was still busy after 60 seconds.

JSONGlide refuses files above 400 MB on purpose, so 60 seconds were never needed. In one look at the memory, the file of 392 MB took 2.6 GB in all processes, and JSON Crack with 2,500 records of movies.json took 3.2 GB.

## Does Blood help, or only the design?

The same steps were written again in plain JavaScript, in `bench/lib/js-core.mjs`: from the bytes of the file to the finished map, without drawing.

- **Port**: the same algorithm and the same results as the Blood core, on typed arrays. `bench/check-js-core.mjs` compares the two value by value, on the three largest files with a sample of 40,000 to 48,000 values.
- **Simple**: `JSON.parse` and one object per card, what most people would write. It does less: it forgets places in the text, exact numbers and repeated keys.

Milliseconds, seven rounds, each in a new page. "First time" is what you get when you open a file. "Later" is the sixth to twelfth time in the same page, when the browser has optimised the code.

<!-- table core -->
| File, cards | Blood, first time | JavaScript port, first time | Simple JavaScript, first time | Blood, later | JavaScript port, later | Simple JavaScript, later |
|---|---|---|---|---|---|---|
| shop-1000, 1,002 | 1.7 (1.5 to 1.7) | 2.9 (2.8 to 3.0) | 1.5 (1.4 to 1.5) | 0.7 (0.6 to 0.8) | 0.8 (0.7 to 0.8) | 0.6 (0.6 to 0.7) |
| cars, 407 | 1.6 (1.6 to 1.8) | 2.8 (2.8 to 2.8) | 1.3 (1.2 to 1.3) | 0.9 (0.6 to 0.9) | 0.6 (0.6 to 0.6) | 0.5 (0.4 to 0.6) |
| movies, 3,202 | 7.5 (7.3 to 7.8) | 14.1 (13.7 to 14.4) | 7.0 (6.8 to 7.7) | 7.4 (6.8 to 7.6) | 9.5 (9.4 to 10.0) | 5.1 (4.9 to 5.4) |
| shop-10000, 10,002 | 5.5 (5.5 to 5.7) | 12.9 (11.7 to 13.1) | 7.9 (7.7 to 8.1) | 4.8 (4.3 to 4.9) | 6.2 (5.9 to 6.9) | 5.3 (4.8 to 5.4) |
| citm_catalog, 12,691 | 6.6 (6.5 to 6.9) | 16.8 (16.6 to 17.2) | 10.0 (9.0 to 10.2) | 4.9 (4.7 to 5.3) | 7.3 (6.9 to 8.1) | 5.8 (5.4 to 5.9) |
| shop-50000, 50,001 | 17.5 (17.4 to 18.1) | 30.9 (30.8 to 32.0) | 29.7 (28.9 to 29.9) | 14.0 (13.7 to 14.6) | 22.1 (21.9 to 22.3) | 20.4 (20.2 to 20.8) |
| shop-100000, 100,002 | 31.2 (30.7 to 32.4) | 55.5 (54.8 to 57.0) | 54.8 (52.2 to 55.5) | 23.9 (23.4 to 24.4) | 44.1 (43.4 to 44.2) | 38.7 (38.3 to 38.9) |
| github-api, 98,301 | 35.5 (35.2 to 35.8) | 70.8 (70.0 to 71.4) | 60.6 (60.2 to 61.9) | 27.5 (27.3 to 27.9) | 55.0 (53.4 to 55.3) | 45.1 (44.8 to 45.5) |
<!-- end -->

**The design is what wins against JSON Crack.** With 1,000 nodes, all of these steps take 1 to 3 ms, in any of the three versions. JSON Crack needs 4.7 seconds for its map. The difference comes from a simple layout in place of a general graph layout, from drawing on the graphics card in place of one page element per node, and from working outside the page's own thread.

**Blood itself helps with large files.** On a first opening it is 1.8 to 2.5 times as fast as the exact port for files of 10,000 cards and more, and 1.4 to 1.8 times as fast as simple JavaScript, which does less work. For the 14.7 MB file that saves 25 to 35 ms, where the whole opening takes 223 ms.

**With small files Blood does not help.** Up to 3,202 cards, simple JavaScript is as fast or slightly faster on the first opening. On movies.json, once optimised, it needs 5.1 ms and Blood 7.4 ms. Nobody would notice either.

Only reading and layout were compared. Search, animation and choosing what is visible are also in Blood, and have no JavaScript version to compare with.

## Where JSONGlide loses or does not win

- **Small maps at reading size: no win.** Up to 1,000 nodes, JSON Crack moves as smoothly as JSONGlide at 100%. With 100 nodes it is as smooth for the whole map too. With cars.json, its zoom at reading size even dropped fewer frames: 0.0% against 2.9%.
- **Graphics memory: a loss.** The graphics process uses more with JSONGlide on most files: 280 MB against 225 MB with 1,000 nodes, and 395 MB with 100,000.
- **Memory added by a small file: a loss.** Opening 100 nodes adds 132 MB in JSONGlide and 23 MB in JSON Crack. The total is still lower in JSONGlide, because JSON Crack starts higher.
- **Even pacing on very large maps: a weak spot.** See "Moving the map".
- **Search: mostly a shorter wait.** JSONGlide waits 90 ms after typing, JSON Crack 300 ms. Without the waits, about 70 ms are left for JSONGlide and 70 to 150 ms for JSON Crack.
- **Blood on small files: no win** over simple JavaScript.
- **Things not in these numbers.** JSON Crack has a full text editor, opens YAML, CSV and XML, and runs jq queries. The measured build of JSONGlide did none of that; the current one opens these formats and runs jq. JSON Crack shows a list of simple values as nodes with labelled lines between them, which some people will prefer.

## Checks

- **The clock.** `bench/film.mjs` records every picture Chrome shows while a file opens, and looks for the first one that is like the last one. For JSON Crack with 1,000 nodes the picture stopped changing after 4,386 ms. The time as in the tables was 4,506 ms in that run. With cars.json it was 877 and 907 ms. So the published times of JSON Crack can be about 0.03 to 0.12 seconds late, because they wait for the end of the fade of its canvas. Without that, no result would be another. For JSONGlide the picture stopped changing after 274 to 317 ms, and the clock says 290 to 323 ms for the camera at rest. Its times for the complete map are earlier than that on purpose, as said above: the map is complete while the camera still moves. The film strips are written to `bench/results`; like the screenshots they are not kept in git.
- **The screen.** Screenshots of the first round are in `bench/results/shots`: after opening, after the search and at 100%. A run is refused if no card is in view.
- **The failures of JSON Crack.** The layout error was seen a second time in another way: in its `/widget` page, in headless Chrome, with a small script that shares nothing with this test. It is an error inside its layout library, elkjs: "Maximum call stack size exceeded". The page then keeps showing its spinner.
- **Interrupted runs.** In the third round somebody closed the lid and the Mac slept. The runs around it are in `bench/results/compare-spoilt.jsonl` with the reason, and were made again. The same goes for runs during which somebody used the Mac, and for citm_catalog in JSONGlide, where my first search word was not in the file. The script now notices these cases by itself.

## Limits of this comparison

- One machine, one browser, one screen with 60 pictures a second. A faster screen would show more difference, or less.
- The generated files are regular. The four public files are there for that reason.
- I wrote JSONGlide and this test. Where a choice was needed I took the one that is better for JSON Crack, but an outsider may find something I missed.
- A time on the screen is right to about one picture, 17 ms.
- JSON Crack is measured with its text editor open, as it comes. That costs it memory and leaves its map 990 of the 1440 points.
- The maps are laid out differently. The whole map of 1,000 nodes is shown at 1.3% in JSON Crack, as one tall column, and at 10.6% in JSONGlide.

## What was changed in JSONGlide for this

No speed was changed. One thing was added to `web/worker.js`: the measuring log, which is off in normal use, now also says when a frame ended and whether words were still missing. The full test suite was run again afterwards, see [test-report.md](test-report.md).

## Repeat it

```sh
sh scripts/build.sh      # JSONGlide
sh bench/setup.sh        # JSON Crack, two builds, and the test files, about 5 GB
sh bench/run.sh          # everything, about two hours on a quiet machine
```
