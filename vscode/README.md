# JSONGlide for Visual Studio Code

> **Beta.** JSONGlide is new and not stable yet. Keep a copy of the files you edit, and please [report what goes wrong](https://github.com/BriyanPatel/jsonglide/issues).

See a JSON file as a map, beside its text. Pan, zoom, fold, search, and edit values on the map. It is made for large files.

![The text of a JSON file at the left and its map at the right. A selected value is marked in both.](docs/map-light.png)

## Open a map

- Right-click a JSON file in the Explorer and choose **Open as Map**.
- Or press the map button at the top right of an open JSON file.
- Or run **JSONGlide: Open as Map** from the Command Palette. This also works for a document that is not saved yet.
- To see only a part, select it, right-click, and choose **Open Selection as Map**.

![A selected part of a file with a map of its own, in the dark theme](docs/selection.png)

## What it does

- **Text and map follow each other.** Select a value on the map and its text is marked. Click in the text and the map goes there. Press `S` on the map to go to the line. You can turn this off with the setting `jsonglide.followSelection`.
- **An edit on the map is an edit of your document.** It has the same undo, the same unsaved mark, and the same save. Only the value you changed is different.
- **Typing in the text updates the map**, and the map stays where it was. While the text is broken, the map shows the last valid version and says what is wrong.
- **Nothing is overwritten in silence.** When the text and the map change at the same time in different lines, both changes stay. When it is the same line, the text wins, you are told, and you can copy what you had typed.
- **Numbers stay as they are written**, such as `12345678901234567890` and `1.500`. Repeated keys are kept.
- **JSON Lines** files (`.jsonl`, `.ndjson`) work too.
- **A tree and a table** beside the map. Press `V` to change between them. An edit there is an edit of your document as well.
- **Tools**, press `T`: compare with a second file, filter with jq, look for odd values, check against a JSON Schema or make one, and make types for TypeScript, Go, Rust and Kotlin.
- Light, dark and high contrast themes. Everything works with the keyboard: press `?` on the map for the list.
- Save the map as a PNG or SVG picture, and the data as CSV, YAML, XML or JSON Lines. If the format cannot hold everything, you are told before.

## Large files

VS Code does not give files above 50 MB to extensions as text. JSONGlide then reads the file itself. The map works as always: you can edit, undo and save, and there is the unsaved mark. If the file has changed on the disk in the meantime, you are asked before it is written over.

Files above 400 MB are refused. A large file needs a lot of memory, several times its size.

## Your data stays with you

The extension makes no network requests and has no telemetry. The map is one page that lies in the extension, and its policy does not let it load anything. It is made to work in restricted workspaces too, because it runs nothing from your project. The filters you used with jq are kept on your computer until you forget them there.

## What does not work

- Above 50 MB: the map does not follow the cursor in the text. Only UTF-8 can be read. An unsaved change makes VS Code keep a backup, and this copies the whole file.
- Comments in JSON are not supported. The map says where the first one is.
- YAML, CSV and XML files have no map of their own document. Paste or drop one on a map, and it opens as a new JSON document. If a tool is open that takes a second file, the tool gets it.
- A map of a selection is not opened again after VS Code was closed.
- Closing the map of an unsaved document can ask whether to save it, also when its text is still open.

## Licence

MIT, see [LICENSE](LICENSE). The page contains work by others, see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
