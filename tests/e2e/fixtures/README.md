`JSONTestSuite` holds the 318 parsing files of https://github.com/nst/JSONTestSuite by Nicolas Seriot,
commit 1ef36fa01286573e846ac449e8683f8833c5b26a, MIT licence (see its LICENSE file). They are not changed.
Files whose name starts with `y_` must be accepted, `n_` refused, and `i_` may go either way.

`yaml-test-suite.json` holds the 402 cases of https://github.com/yaml/yaml-test-suite, release data-2022-01-17, MIT licence
(in the file). `json` is what a case means, where JSON can hold it, and `error` marks those that must be refused.

`jq.json` holds filters, documents, and what jq 1.8.2 answered to them on a computer.

`json-schema-test-suite.json` holds the validation tests of https://github.com/json-schema-org/JSON-Schema-Test-Suite, commit
e050c44b63a01999cc42380509f89b8c7f7e96cf, MIT licence (in the file). Only white space was taken out, so numbers are as written.
The tests of proposals are not in it.
