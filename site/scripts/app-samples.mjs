// Files for the pictures of the app: the same invented register of lighthouses, one year later, with slips, and as CSV.
import { makeLights } from '../src/sample.js';

const from = () => JSON.parse(makeLights());

// One year later: a new sea, lights that are gone, and lights that were changed.
export function nextYear() {
  const all = from(), spare = JSON.parse(makeLights(3)).seas;
  all.printed = '2027-12-30';
  const { biscay, baltic, hebrides, aegean, azores, adriatic } = all.seas;
  biscay.lights[214].status = 'lit';
  biscay.lights.splice(640, 90);
  hebrides.lights.splice(300, 160);
  azores.lights.splice(220, 0, ...spare.azores.lights.slice(0, 150).map((l) => ({ ...l, id: l.id + 50000 })));
  aegean.lights.push(...spare.aegean.lights.slice(0, 120).map((l) => ({ ...l, id: l.id + 50000 })));
  for (let i = 900; i < 1300; i++) baltic.lights[i].period = baltic.lights[i].period % 30 + 1;
  for (let i = 200; i < 420; i++) adriatic.lights[i].automatic = !adriatic.lights[i].automatic;
  all.seas.ligurian = { lights: spare.tyrrhenian.lights.slice(0, 260).map((l) => ({ ...l, id: l.id + 90000 })) };
  return JSON.stringify(all, null, 2);
}

// With a date for each light, and a few slips of the kind that people and programs make.
export function withSlips() {
  const all = from();
  let day = 0;
  for (const sea of Object.values(all.seas)) for (const l of sea.lights) l.inspected = new Date(Date.UTC(2026, 0, 5 + (day += 7) % 340)).toISOString().slice(0, 10);
  const { biscay, baltic, hebrides, aegean, azores, adriatic, tyrrhenian } = all.seas;
  baltic.lights[1204].inspected = '2026-02-30';
  biscay.lights[800].height = '86.0';
  hebrides.lights[77].colour = 'whtie';
  for (const i of [310, 311, 902]) delete aegean.lights[i].period;
  const slip = azores.lights[502];
  azores.lights[502] = Object.fromEntries(Object.entries(slip).map(([k, v]) => [k === 'height' ? 'heigth' : k, v]));
  adriatic.lights[640].id = adriatic.lights[639].id;
  tyrrhenian.lights[88].height = 4120;
  return JSON.stringify(all, null, 2);
}

export function asCsv(sea = 'hebrides') {
  const rows = from().seas[sea].lights.map((l) => [l.id, l.name, l.colour, l.period, l.height, l.status, l.automatic, l.position.lat, l.position.lon]);
  return ['id,name,colour,period,height,status,automatic,lat,lon', ...rows.map((r) => r.join(','))].join('\n') + '\n';
}

export const schema = JSON.stringify({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object', required: ['register', 'printed', 'seas'],
  properties: { printed: { type: 'string', format: 'date' }, seas: { type: 'object', additionalProperties: { type: 'object', properties: { lights: { type: 'array', items: { $ref: '#/$defs/light' } } } } } },
  $defs: { light: { type: 'object', required: ['id', 'name', 'colour', 'period', 'height', 'status'], properties: {
    id: { type: 'integer' }, colour: { enum: ['white', 'red', 'green'] }, period: { type: 'integer', minimum: 1 }, height: { type: 'number', maximum: 150 }, inspected: { type: 'string', format: 'date' },
  } } },
}, null, 2);
