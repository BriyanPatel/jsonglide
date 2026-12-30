// For a program that shows this page as a part of itself, such as an extension of an editor. Its
// own script in the page calls `atlas.host({...})`. There is no door for others: the page listens
// to no message from another window, and browsers keep other websites and frames out of `atlas`.
//
//   const page = atlas.host({
//     title({ name, edited }) {},           // the name of the document, and whether it is saved
//     changed({ edited, undo, redo }) {},   // after each change of the text
//     save({ name, kind, blob }) {},        // instead of a download; answer false to download
//   });
//   page.open(bytes, 'data.json');          // an ArrayBuffer or a Uint8Array
//   await page.bytes();                     // the text now, in the format it came in, as a Blob
//   page.saved(); page.undo(); page.redo(); page.theme('dark');

export function hostHandle({ app, bring, made, saved, undo, redo, theme, listen }) {
  return (listener) => {
    listen(listener);
    app.on('title', (now) => listener.title?.(now));
    app.on('document', (how) => { if (how !== 'open') listener.changed?.({ edited: app.edited(), undo: app.facts().undo, redo: app.facts().redo }); });
    return Object.freeze({
      open: (bytes, name) => bring(bytes instanceof Uint8Array ? bytes.slice().buffer : bytes, name),
      bytes: made, saved, undo, redo, theme,
    });
  };
}
