## Make types

`core/types.spec.js` checks up to 4,000 random documents against their own types with a judge written for the test: every value has to fit, whether dictionaries are looked for or not. It compares the four texts for one nasty document with files in `fixtures/types`.

`core/types-compilers.spec.js` gives 70 documents, nasty and random, to the real compilers. They have to compile the types, read the document, and write it again with the same values. It is skipped where a compiler is missing, and they are not part of this project. The folder in `TYPES_TOOLS` may hold them, as the top of the file says. Run by hand on 30 December 2026, all passed, with TypeScript 5.9.3, Go 1.27.5, Rust 1.101.0 with serde 1.0.228 and serde_json 1.0.149, and Kotlin 2.5.0 with kotlinx.serialization 1.13.0. The first run fetches serde from crates.io.

Faults these tests found while this was made, all mended:

| Fault | Found by |
|---|---|
| In a chain of joined objects, null could get lost | random documents |
| serde stops the compiler when `rename_all` meets a name that begins with a letter such as `名` | Rust |
| serde_json is wrong in the last digit of some numbers unless its feature `float_roundtrip` is on | Rust |
| A Go type made from `json.Number` alone does not read numbers | Go |
| kotlinx.serialization reads a `JsonPrimitive` of any size, but rounds it in writing | Kotlin |

Not tested: a real screen reader, other versions of the compilers, Kotlin outside the JVM.
