// A tool that needs no document, with a text as its result.
export function open(panel, app) {
  panel.code(`${app.name() || 'nothing'}\n`.repeat(3), { name: 'letters.txt' });
  panel.say('Ready');
  return { changed(how) { panel.say(`Changed: ${how}`); } };
}
