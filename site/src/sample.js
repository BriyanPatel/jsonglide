// lights.json, the file this page flies through: an invented register of lighthouses.
// Made in the visitor's browser, always the same, so nothing large has to be downloaded.
// This function runs inside the engine's worker, so it may not use anything outside itself.

// `other` gives another register of the same size with other lights in it.
export function makeLights(other = 0) {
  let s = 20261230 + other * 7919;
  const roll = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (list) => list[Math.floor(roll() * list.length)];
  const some = (from, to) => from + Math.floor(roll() * (to - from + 1));

  const seas = {
    'north sea': [2300, 56, 3], biscay: [1500, 45, -4], skagerrak: [420, 58, 9], hebrides: [1150, 57, -7], azores: [640, 38, -28],
    kattegat: [380, 57, 11], adriatic: [1320, 43, 15], baltic: [1900, 58, 19], tyrrhenian: [760, 40, 12], aegean: [1480, 38, 25], faroes: [270, 62, -7],
  };
  const first = ['Arrow', 'Tern', 'Copper', 'Long', 'Saint Elm', 'Bell', 'Widow', 'Salt', 'Raven', 'Kelp', 'Amber', 'North', 'Gannet', 'Hollow', 'Lantern', 'Otter'];
  const last = ['Point', 'Skerry', 'Rock', 'Head', 'Ness', 'Bank', 'Mole', 'Stack', 'Reef', 'Sound'];
  const people = ['Aiko Mori', 'Inês Carvalho', 'Tomasz Zieliński', 'Maren Holm', 'Idris Bello', 'Elif Demir', 'Jonas Berg', 'Nuala Keane', 'Luca Ferri', 'Sana Aziz', 'Piet Visser', 'Noor Haddad'];
  const notes = ['Fog signal on request', 'Relit after repairs', 'Boat landing in calm weather only', 'Painted this year', 'Visible above the fog', null];

  let id = 1000;
  const out = {};
  for (const [name, [count, lat, lon]] of Object.entries(seas)) {
    const lights = [];
    for (let i = 0; i < count; i++) {
      const light = {
        id: id++, name: `${pick(first)} ${pick(last)}`, colour: pick(['white', 'white', 'red', 'green']), period: some(2, 30), height: some(60, 940) / 10, status: 'lit', automatic: roll() > 0.3,
        position: { lat: Math.round((lat + roll() * 4 - 2) * 1e4) / 1e4, lon: Math.round((lon + roll() * 4 - 2) * 1e4) / 1e4 },
      };
      const keepers = roll() < 0.18 ? 0 : some(1, 3);
      if (keepers) light.keepers = Array.from({ length: keepers }, () => ({ name: pick(people), since: some(1961, 2025) }));
      if (roll() > 0.7) light.note = pick(notes);
      // The one mistake in the file: its note says it was relit, its status was never changed.
      if (name === 'biscay' && i === 214) { light.name = 'Lantern Head'; light.status = 'dark'; light.note = 'Relit after repairs'; }
      lights.push(light);
    }
    out[name] = { lights };
  }
  return JSON.stringify({ register: 'Lights of eleven seas', printed: '2026-12-30', seas: out }, null, 2);
}
