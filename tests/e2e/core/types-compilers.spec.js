// The types that the page makes, given to the real compilers: they have to compile, read the document
// they were made from, and write it again with the same values. Each language is skipped when its
// compiler is not here. TYPES_TOOLS names a folder with ts/package (the npm package typescript),
// go-dir/go, rust, kotlinc and jars (kotlinx-serialization core.jar and json.jar), all optional.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dice, maker, root } from './lib.js';
import { types } from './types.js';

const tools = process.env.TYPES_TOOLS ?? '', work = join(root, 'build/types-compilers');
const found = (...places) => places.find((p) => (p.includes('/') ? existsSync(p) : spawnSync('which', [p]).status === 0));
const tsc = found(join(tools, 'ts/package/bin/tsc'), 'tsc'), go = found(join(tools, 'go-dir/go/bin/go'), 'go'), cargo = found(join(tools, 'rust/bin/cargo'), 'cargo'), kotlinc = found(join(tools, 'kotlinc/bin/kotlinc'), 'kotlinc');
const run = (file, args, options) => { const r = spawnSync(file, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...options }); expect(r.status, `${r.error ?? ''}${r.stdout.slice(-3000)}${r.stderr.slice(-6000)}`).toBe(0); return r.stdout; };
const fresh = (name) => { const at = join(work, name); rmSync(at, { recursive: true, force: true }); mkdirSync(at, { recursive: true }); return at; };

// Hand-made documents for what each language is strict about, then random ones with a fixed seed.
const nasty = readFileSync(join(root, 'tests/e2e/fixtures/types/nasty.json'), 'utf8');
const some = [
  nasty,
  // Only small numbers, so that Rust makes enums.
  '{"mix":[1,"a",null,true],"deep":[{"v":[1]},{"v":{"x":1}},{"v":"s"}],"v":[{"v":1.5},{"v":[2]}],"self":{"a":1,"next":{"a":2,"next":"end"}}}',
  '[[],[1,2.5],[-0]]', '"text"', 'null', '{}', '[{"a":{}},{"a":null},{}]', '18446744073709551615', '[1e400,12]', '[null,-9223372036854775808]',
  '{"list":{"value":1,"rest":{"value":2,"rest":{"value":3,"rest":null}}}}',
  '{"a":{"b":{"a":{"b":{"a":{"b":{}}}}}}}',
  `{${Array.from({ length: 300 }, (_, i) => `"field ${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10) % 10]}${'abc'[Math.floor(i / 100)]}":${i % 3 ? i : `"${i}"`}`).join()}}`,
];
const { document, whole } = maker(dice(77));
const noTwice = (text) => { try { return JSON.stringify(JSON.parse(text, (_, v, { source }) => (typeof v === 'number' && source ? JSON.rawJSON(source) : v))); } catch { return null; } };
while (some.length < 70) { const t = whole(noTwice(document()).replace(/\\u[dD][89a-fA-F]../g, 'x')); if (t.length < 40_000) some.push(noTwice(t)); }

// Values with their numbers as written, and compared as numbers of any size.
const values = (text) => JSON.parse(text, (_, v, { source }) => (typeof v === 'number' ? { number: source } : v));
function same(a, b, where, how) {
  if (a?.number && b?.number) {
    const ints = [a, b].every((n) => /^-?\d+$/.test(n.number));
    return (ints ? BigInt(a.number) === BigInt(b.number) || Number(a.number) === Number(b.number) && how.floats : Number(a.number) === Number(b.number)) ? [] : [`${where}: ${a.number} became ${b.number}`];
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b ? [] : [`${where}: ${JSON.stringify(a)} became ${JSON.stringify(b)}`];
  if (Array.isArray(a) !== Array.isArray(b)) return [`${where}: a list and an object`];
  const out = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const has = Object.hasOwn(a, k), kept = Object.hasOwn(b, k);
    if (has && kept) out.push(...same(a[k], b[k], `${where}.${k}`, how));
    else if (how.lost?.(k) || ((has ? a[k] : b[k]) === null && how.nulls)) continue;
    else out.push(`${where}.${k}: ${has ? 'lost' : 'new'}`);
  }
  return out;
}
async function make(language, options) {
  const all = [];
  for (const [i, json] of some.entries()) all.push({ i, json, ...(await types(json, language, options)) });
  return all;
}
function check(all, folder, lost) {
  const wrong = [];
  for (const { i, json, facts, text, notes } of all) {
    const got = readFileSync(join(folder, `${i}.out`), 'utf8');
    // A loss that the page tells about: JsonElement rounds large numbers in writing.
    const known = notes.some((n) => n.includes('not when it writes'));
    if (known && got.includes('special floating-point')) continue;
    if (got.startsWith('ERROR')) { wrong.push(`${i}: ${got.slice(0, 300)}\n${json.slice(0, 200)}`); continue; }
    wrong.push(...same(values(json), values(got), `${i}`, { nulls: facts.maybe, lost, floats: known || /f64|float64|Double/.test(text) }).slice(0, 3));
  }
  expect(wrong).toEqual([]);
}

test.describe.configure({ timeout: 600_000 });

// TypeScript takes these for what every object has already, but only in a literal, as here.
const OWN = /\b(constructor|__proto__)\b/g;
test('TypeScript takes the types and the document as one of them', async () => {
  test.skip(!tsc, 'tsc is not here');
  const at = fresh('ts');
  for (const style of ['interface', 'type']) for (const { i, json, text } of await make('typescript', { style })) writeFileSync(join(at, `${style}${i}.ts`), `${text.replace(OWN, '$1_')}\nexport const it: Root = ${noTwice(json).replace(OWN, '$1_').replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)};\n`);
  run(process.execPath, [tsc, '--noEmit', '--strict', '--exactOptionalPropertyTypes', '--target', 'es2022', '--module', 'esnext', ...['interface', 'type'].flatMap((s) => some.map((_, i) => `${s}${i}.ts`))], { cwd: at });
});

for (const pointers of [true, false]) test(`Go reads and writes the document, ${pointers ? 'with' : 'without'} pointers`, async () => {
  test.skip(!go, 'go is not here');
  const at = fresh(`go-${pointers}`), all = await make('go', { pointers });
  writeFileSync(join(at, 'go.mod'), 'module t\n\ngo 1.24\n');
  for (const { i, json, text } of all) { mkdirSync(join(at, `d${i}`)); writeFileSync(join(at, `d${i}/t.go`), text.replace('package main', `package d${i}`)); writeFileSync(join(at, `${i}.json`), json); }
  writeFileSync(join(at, 'main.go'), `package main
import ("bytes"; "encoding/json"; "fmt"; "os"
${all.map(({ i }) => `"t/d${i}"`).join('\n')})
func try[T any](n int) {
	data, _ := os.ReadFile(fmt.Sprintf("%d.json", n))
	var v T
	err := json.Unmarshal(data, &v)
	var out bytes.Buffer
	if err == nil { e := json.NewEncoder(&out); e.SetEscapeHTML(false); err = e.Encode(v) }
	if err != nil { out.Reset(); out.WriteString("ERROR " + err.Error()) }
	os.WriteFile(fmt.Sprintf("%d.out", n), out.Bytes(), 0o644)
}
func main() {
${all.map(({ i }) => `try[d${i}.Root](${i})`).join('\n')}
}
`);
  const env = { ...process.env, GOCACHE: join(work, 'go-cache'), GOTOOLCHAIN: 'local', GOFLAGS: '-mod=mod', GOPROXY: 'off' };
  expect(run(join(go, '../gofmt'), ['-l', ...all.map(({ i }) => `d${i}`)], { cwd: at }), 'gofmt would change these').toBe('');
  run(go, ['vet', ...all.map(({ i }) => `./d${i}`)], { cwd: at, env });
  run(go, ['run', '.'], { cwd: at, env });
  if (pointers) check(all, at, (k) => !/^[-!#$%&()*+./:;<=>?@[\]^_{|}~ \p{L}\p{Nd}]+$/u.test(k));
  else for (const { i } of all) expect(readFileSync(join(at, `${i}.out`), 'utf8')).not.toContain('ERROR');
});

for (const enums of [true, false]) test(`Rust reads and writes the document, ${enums ? 'with enums' : 'with open values'}`, async () => {
  test.skip(!cargo, 'cargo is not here');
  const at = fresh(`rust-${enums}`), all = await make('rust', { enums });
  // A program for each set of features that the first line of the types asks for.
  const env = { ...process.env, CARGO_HOME: join(work, 'cargo'), CARGO_TARGET_DIR: join(work, 'rust-target'), PATH: `${join(cargo, '..')}:${process.env.PATH}` };
  const features = (d) => d.text.match(/serde_json = .*features = \[(.*)\]/)?.[1] ?? '';
  for (const wanted of new Set(all.map(features))) {
    const part = all.filter((d) => features(d) === wanted), name = `types-${wanted.replace(/\W+/g, '')}`, to = join(at, name);
    mkdirSync(join(to, 'src'), { recursive: true });
    writeFileSync(join(to, 'Cargo.toml'), `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2024"\n[dependencies]\nserde = { version = "=1.0.228", features = ["derive"] }\nserde_json = { version = "=1.0.149", features = [${wanted}] }\n`);
    for (const { i, json, text } of part) { writeFileSync(join(to, `src/d${i}.rs`), text); writeFileSync(join(at, `${i}.json`), json); }
    writeFileSync(join(to, 'src/main.rs'), `#![allow(dead_code, uncommon_codepoints, mixed_script_confusables, confusable_idents)]\n#![deny(nonstandard_style)]\n${part.map(({ i }) => `mod d${i};`).join('\n')}
fn attempt<T: serde::de::DeserializeOwned + serde::Serialize>(n: u32) {
    let text = std::fs::read_to_string(format!("{n}.json")).unwrap();
    let out = serde_json::from_str::<T>(&text).and_then(|v| serde_json::to_string(&v)).unwrap_or_else(|e| format!("ERROR {e}"));
    std::fs::write(format!("{n}.out"), out).unwrap();
}
fn main() {\n${part.map(({ i }) => `attempt::<d${i}::Root>(${i});`).join('\n')}\n}\n`);
    run(cargo, ['run', '--quiet', '--manifest-path', join(to, 'Cargo.toml')], { cwd: at, env });
  }
  check(all, at);
});

for (const always of [false, true]) test(`Kotlin reads and writes the document, ${always ? 'with every name written out' : 'with names where they differ'}`, async () => {
  test.skip(!kotlinc || !existsSync(join(tools, 'jars/json.jar')), 'kotlinc or kotlinx.serialization is not here');
  const at = fresh(`kotlin-${always}`), all = await make('kotlin', { always });
  mkdirSync(join(at, 'src'));
  for (const { i, json, text } of all) { writeFileSync(join(at, `src/d${i}.kt`), text.replace('\n\n', `\n\npackage d${i}\n\n`)); writeFileSync(join(at, `${i}.json`), json); }
  writeFileSync(join(at, 'src/main.kt'), `import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.encodeToString
inline fun <reified T> attempt(n: Int) {
    val out = try { Json.encodeToString(Json.decodeFromString<T>(File("$n.json").readText())) } catch (e: Exception) { "ERROR $e" }
    File("$n.out").writeText(out)
}
fun main() {\n${all.map(({ i }) => `    attempt<d${i}.Root>(${i})`).join('\n')}\n}\n`);
  const jars = ['core', 'json'].map((j) => join(tools, `jars/${j}.jar`)).join(':'), plugin = join(kotlinc, '../../lib/kotlinx-serialization-compiler-plugin.jar');
  run(kotlinc, ['-nowarn', '-cp', jars, `-Xplugin=${plugin}`, '-include-runtime', '-d', 'all.jar', 'src'], { cwd: at });
  run('java', ['-cp', `all.jar:${jars}`, 'MainKt'], { cwd: at });
  check(all, at);
});
