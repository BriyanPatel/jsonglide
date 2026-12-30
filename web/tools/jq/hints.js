// What a person can do about an error of jq, in plain words, next to what jq says itself. Most
// people who meet these errors have written a filter that is right but for one small thing. Code is
// between backticks.

const name = (text, form) => text.match(form)?.[1];

export function hint(error, filter) {
  const f = filter.trim();
  if (/^jq\s/.test(f)) return 'Write only the filter here: without jq, its options and the quotes around it.';
  if (/^'.*'$/s.test(f)) return 'Leave out the quotes around the filter. They are only for a command line.';
  if (/syntax error/.test(error) && /'/.test(f)) return 'Text needs double quotes here: `"text"`, not `\'text\'`.';
  if (/=>/.test(f) && /syntax error/.test(error)) return 'jq has no arrow functions. Use the dot: `map(.price * 2)`.';
  if (/&&|\|\|/.test(f) && /syntax error/.test(error)) return 'jq writes the words `and`, `or` and `not`: `select(.a and .b)`.';
  if (/unexpected end of file|unterminated/i.test(error)) return 'The filter ends too early. Something is still open: a bracket, a quote, or an `if` without `end`.';
  if (/module not found/.test(error)) return 'Modules are files, and this page cannot read files by itself. Put the function into the filter: `def name: …;`';

  const missing = name(error, /^jq: error: (\$?[\w:]+)(?:\/\d+)? is not defined/m), counted = Number(name(error, /\/(\d+) is not defined/m) ?? 0);
  if (missing?.startsWith('$')) return `Give it a value first: \`… as ${missing} | …\``;
  if (missing) {
    const key = f.match(new RegExp(`\\.([\\w-]*-${missing}[\\w-]*)`))?.[1];
    if (key) return `A key with a minus sign needs quotes: \`."${key}"\``;
    if (counted) return `This jq has no ${missing} that takes ${counted === 1 ? 'one thing' : `${counted} things`} in brackets.`;
    return `jq knows no ${missing}. A key needs a dot: \`.${missing}\`. Text needs quotes: \`"${missing}"\`.`;
  }
  if (/syntax error/.test(error)) return /\.\s*$|\|\s*$|,\s*$/.test(f) ? 'Something has to follow at the end.' : 'jq cannot read it from the marked place on. Often a `|` or a comma is missing just before.';

  const key = name(error, /Cannot index \w+ with (?:string )?\(?"([^"]*)"/);
  if (/Cannot index array with/.test(error) && key !== undefined) return `Here is a list, and .${key} is in its items. Take them out first: \`.[] | .${key}\``;
  if (/Cannot index \w+ with/.test(error) && key !== undefined) return `There is no .${key} in a simple value. With a question mark such values are skipped: \`.${key}?\``;
  if (/Cannot index object with number/.test(error)) return 'Here is an object, so use a key and not a number. `to_entries` makes a list of it.';
  if (/Cannot index object with/.test(error)) return 'Here is an object. It takes a key, which is text.';
  if (/Cannot iterate over null/.test(error)) return 'What stands before `[]` is missing or null here. `[]?` skips such places.';
  if (/Cannot iterate over/.test(error)) return 'Only lists and objects can be taken apart with `[]`. `[]?` skips everything else.';
  if (/cannot be divided because the divisor is zero/.test(error)) return 'Leave the zeros out first: `select(. != 0)`.';
  if (/cannot be (added|subtracted|multiplied|divided)/.test(error)) return 'Both sides must be of the same kind. `tonumber` and `tostring` turn one into the other.';
  if (/cannot be matched, as it is not a string/.test(error)) return 'Only text can be searched like this. Put `strings |` or `tostring |` before it.';
  if (/is not valid in a csv row|cannot be csv-formatted|cannot be tsv-formatted/.test(error)) return '@csv and @tsv take a list of simple values for each row: `.[] | [.a, .b] | @csv`';
  if (/has no keys/.test(error)) return 'Only objects and lists have keys. `objects |` leaves out the rest.';
  if (/cannot be parsed as a number/.test(error)) return 'This text is not a number. `tonumber?` skips what is none.';
  return '';
}
