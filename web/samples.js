// Sample documents. The large ones are made here, always the same, so nothing has to be fetched.

function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const voyage = `{
  "voyage": "NS-2204",
  "vessel": {
    "name": "Marguerite K",
    "imo": 9412874,
    "flag": "PT",
    "tonnage": 28430.5,
    "holds": [
      { "name": "Fore", "capacity": 6200, "sealed": true, "cargo": ["cork", "olive oil", "tile"] },
      { "name": "Mid", "capacity": 9800, "sealed": true, "cargo": ["machine parts"] },
      { "name": "Aft", "capacity": 5400, "sealed": false, "cargo": [] }
    ]
  },
  "crew": {
    "count": 19,
    "officers": [
      { "name": "Inês Carvalho", "rank": "master", "since": "2019-03-11", "licence": { "number": "PT-88213", "valid": true } },
      { "name": "Tomasz Zieliński", "rank": "chief mate", "since": "2021-08-02", "licence": { "number": "PL-10442", "valid": true } },
      { "name": "Aiko Mori", "rank": "chief engineer", "since": "2016-01-20", "licence": { "number": "JP-70913", "valid": false } }
    ]
  },
  "route": [
    { "name": "Lisbon", "eta": null, "departed": "2026-04-02T05:40:00Z", "position": { "lat": 38.7071, "lon": -9.1355 } },
    { "name": "Brest", "eta": "2026-04-04T11:15:00Z", "departed": "2026-04-04T21:00:00Z", "position": { "lat": 48.3829, "lon": -4.4951 } },
    { "name": "Rotterdam", "eta": "2026-04-06T07:30:00Z", "departed": null, "position": { "lat": 51.9497, "lon": 4.1453 } }
  ],
  "weather": {
    "issued": "2026-04-03T18:00:00Z",
    "wind": { "from": "WSW", "knots": 24, "gusts": 33 },
    "sea": { "height": 2.7, "period": 8, "state": "rough" },
    "warnings": ["gale: Biscay", "fog: Dover"]
  },
  "documents": { "manifest": "https://example.org/ns-2204/manifest.pdf", "customs": "cleared", "insured": true }
}
`;

const tricky = String.raw`{
  "why": "Values that other tools often change without saying so",
  "big numbers": {
    "id": 12345678901234567890,
    "negative": -9007199254740993,
    "precise": 0.1000000000000000055511151231257827,
    "tiny": 1.0E-400,
    "trailing zeros": 1.500
  },
  "text": {
    "escapes": "tab\tnew line\nquote\"backslash\\",
    "accents": "caf\u00e9 = café",
    "emoji": "\ud83c\udf0a 🌊 👩🏽‍🚀",
    "half a pair": "\ud83d is kept as it is",
    "scripts": ["日本語", "العربية", "हिन्दी", "Ελληνικά", "עברית"],
    "direction trick": "abc\u202efdp.exe",
    "empty": ""
  },
  "same key": 1,
  "same key": 2,
  "s\u0061me key": 3,
  "": "an empty key",
  "odd 'key' [0].x": { "path": "copy my path" },
  "numbers as text": ["123", 123, "true", true, "null", null],
  "nothing inside": { "object": {}, "array": [] },
  "deep": [[[[[[[["the bottom"]]]]]]]]
}
`;

const broken = `{
  "name": "Harbour lights",
  "lights": [
    { "id": 1, "colour": "red", "period": 4 },
    { "id": 2, "colour": "green" "period": 6 },
    { "id": 3, "colour": "white", "period": 10 }
  ]
}
`;

const makers = ['Aalto', 'Bergen', 'Corvo', 'Dara', 'Elin', 'Fjord', 'Galway', 'Hanko'];
const things = ['lamp', 'chair', 'kettle', 'rope', 'compass', 'blanket', 'lantern', 'bench', 'mug', 'shelf'];
const places = ['Lisbon', 'Oslo', 'Kobe', 'Halifax', 'Valparaíso', 'Gdańsk', 'Mombasa', 'Busan'];

export function shop(products, seed) {
  const roll = dice(seed);
  const pick = (list) => list[Math.floor(roll() * list.length)];
  const groups = {};
  for (let i = 0; i < products; i++) {
    const thing = pick(things);
    const item = {
      id: 100000 + i, name: `${pick(makers)} ${thing}`, price: Math.round(roll() * 40000) / 100, active: roll() > 0.2,
      size: { w: Math.round(roll() * 90) + 5, h: Math.round(roll() * 160) + 5, unit: 'cm' },
      stock: Array.from({ length: 1 + Math.floor(roll() * 3) }, () => ({ place: pick(places), count: Math.floor(roll() * 500) })),
    };
    if (roll() > 0.6) item.note = roll() > 0.5 ? 'Ships flat' : null;
    ((groups[thing] ??= { items: [] }).items).push(item);
  }
  return JSON.stringify({ made: '2026-12-01', currency: 'EUR', shelves: groups }, null, 2);
}

export const samples = [
  { id: 'voyage', name: 'voyage.json', title: 'A voyage', about: 'Small and nested', make: () => voyage },
  { id: 'tricky', name: 'tricky-values.json', title: 'Tricky values', about: 'Big integers, escapes, repeated keys', make: () => tricky },
  { id: 'shop', name: 'shop.json', title: 'A shop', about: 'About 4,000 cards', make: () => shop(760, 7) },
  { id: 'large', name: 'large-shop.json', title: 'A large shop', about: 'About 63,000 cards', make: () => shop(12600, 11) },
  { id: 'broken', name: 'broken.json', title: 'A broken file', about: 'Shows how errors look', make: () => broken },
];
