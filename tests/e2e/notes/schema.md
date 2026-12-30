## JSON Schema

`core/schema.spec.js` runs the official JSON Schema Test Suite (commit e050c44, 30 December 2026) for drafts 4, 6, 7, 2019-09 and 2020-12, required and optional, each test in two ways: listing all faults, and stopping at the first. The tests of proposals are left out. Schemas that a test refers to are given as files. All pass except four optional ones of draft 7 about `contentMediaType` and `contentEncoding`. 12,000 random patterns are compared with the regular expressions of the browser, and 1,200 random documents have to fit the schema made from them, one in ten of these schemas also by the rules for schemas.

Tried once by hand, not part of the tests: eight public schemas (compose, dependabot, GeoJSON, GitHub workflows, OpenAPI 3.0 and 3.1, renovate, tsconfig) with 1,500 random documents each gave the same answer as Ajv 8.17.1, except for one that has rules beside `$ref` in draft 7, which Ajv uses and the draft does not. The descriptions of GitHub's API (280,000 values) fit the schemas of OpenAPI, and 14.6 MB of country borders fit that of GeoJSON. A document of 109 MB with 3.9 million values was checked in Node, with no piece of work longer than 9 ms. So was a small document with the 1.1 MB schema of Kubernetes, and with one of 11 MB.

Not tested: a real screen reader, and schemas above 11 MB.
