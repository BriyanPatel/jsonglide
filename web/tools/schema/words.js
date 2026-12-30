// Faults in plain words. A sentence goes on from the path, so `$.price` "must be a number, but is text".

import { count, several } from '../../bits.js';
import { FALSE, LIST, NULL, NUMBER, OBJECT, STRING, TRUE } from '../../doc.js';
import { called } from './formats.js';
import { show } from './json.js';

const TYPES = { null: 'null', boolean: 'true or false', number: 'a number', integer: 'a whole number', string: 'text', array: 'a list', object: 'an object' };
const FOUND = { [NULL]: 'null', [FALSE]: 'false', [TRUE]: 'true', [NUMBER]: 'a number', [STRING]: 'text', [LIST]: 'a list', [OBJECT]: 'an object' };
const short = (text, n = 60) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
const or = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list.at(-1)}`);
const some = (list) => { const first = list.slice(0, 5).map((v) => short(show(v), 40)); return list.length > 5 ? `${first.join(', ')} or ${count(list.length - 5)} more` : or(first); };
const many = (n, one) => several(n, one);

function sentence({ key, want, by }, i, more, ask) {
  const now = (n = 40) => short(i < 0 ? JSON.stringify(ask.text(i)) : ask.doc.raw(i).slice(0, 400).replace(/\s+/g, ' '), n);
  switch (key) {
    case 'type': return `must be ${or(want.map((t) => TYPES[t]))}, but is ${ask.type(i) === NUMBER || (ask.type(i) === STRING && want.some((t) => t === 'number' || t === 'integer' || t === 'boolean')) ? `${ask.type(i) === STRING ? 'the text ' : ''}${now()}` : FOUND[ask.type(i)]}`;
    case 'required': return `has no ${JSON.stringify(want)}`;
    case 'dependentRequired': return `has ${JSON.stringify(by)}, so it needs ${JSON.stringify(want)} too`;
    case 'enum': return want.length ? `must be ${some(want)}, but is ${now()}` : 'can have no value that fits, because the list of allowed values is empty';
    case 'const': return `must be ${short(show(want[0]))}, but is ${now()}`;
    case 'minimum': return `must be ${want} or more, but is ${now()}`;
    case 'maximum': return `must be ${want} or less, but is ${now()}`;
    case 'exclusiveMinimum': return `must be more than ${want}, but is ${now()}`;
    case 'exclusiveMaximum': return `must be less than ${want}, but is ${now()}`;
    case 'multipleOf': return `must be a multiple of ${want}, but is ${now()}`;
    case 'minLength': return `must have ${many(want, 'letter')} or more, but has ${count(ask.long(i))}`;
    case 'maxLength': return `must have ${many(want, 'letter')} or fewer, but has ${count(ask.long(i))}`;
    case 'pattern': return `must fit the pattern ${short(want, 80)}, but is ${now()}`;
    case 'format': return `must be ${called[want]}, but is ${now()}`;
    case 'minItems': return `must have ${many(want, 'item')} or more, but has ${count(more)}`;
    case 'maxItems': return `must have ${many(want, 'item')} or fewer, but has ${count(more)}`;
    case 'minProperties': return `must have ${many(want, 'key')} or more, but has ${count(more)}`;
    case 'maxProperties': return `must have ${many(want, 'key')} or fewer, but has ${count(more)}`;
    case 'uniqueItems': return `is the same as ${ask.doc.path(more)}, and each item may be there only once`;
    case 'contains': return `must have ${many(want, 'item')} of the kind that the schema asks for, but has ${count(more)}`;
    case 'maxContains': return `may have only ${many(want, 'item')} of the kind that the schema tells, but has ${count(more)}`;
    case 'additionalProperties': case 'unevaluatedProperties': return 'has a key that the schema does not allow here';
    case 'tooMany': case 'unevaluatedItems': return 'is one item more than the schema allows';
    case 'false': return 'may not be here at all';
    case 'anyOf': return `fits none of the ${count(want)} forms that are allowed`;
    case 'oneOf': return more ? `fits ${count(more.length)} forms (${or(more.map(String))}), but must fit exactly one` : `fits none of the ${count(want)} forms that are allowed`;
    case 'not': return 'has a form that the schema forbids';
    default: return `does not fit ${key}`;
  }
}
export const told = (rule, i, more, ask) => (i < 0 ? `The key ${sentence(rule, i, more, ask)}` : sentence(rule, i, more, ask));

// A rule without a value, to choose by: "price: must be a number".
export function kind({ key, want, by, where }) {
  const name = where.replace(/\/[^/]*$/, '').replace(/.*\//, '').replaceAll('~1', '/').replaceAll('~0', '~');
  const what = { type: () => `must be ${or(want.map((t) => TYPES[t]))}`, required: () => `needs ${JSON.stringify(want)}`, dependentRequired: () => `needs ${JSON.stringify(want)} with ${JSON.stringify(by)}`, enum: () => 'must be one of a list', const: () => `must be ${short(show(want[0]), 30)}`, additionalProperties: () => 'unknown key', unevaluatedProperties: () => 'unknown key', anyOf: () => 'fits no allowed form', oneOf: () => 'must fit exactly one form', not: () => 'forbidden form', false: () => 'may not be here', uniqueItems: () => 'repeated item', tooMany: () => 'too many items', unevaluatedItems: () => 'too many items', format: () => `must be ${called[want]}`, pattern: () => 'must fit a pattern' }[key]?.() ?? `${key} ${want ?? ''}`.trim();
  return { name, what };
}
