## YAML

`core/yaml.spec.js` runs all 402 cases of the YAML test suite of 17 January 2022 through reading: 94 have to be refused, and the values of the others are compared where the suite has JSON for them. 2,000 random documents and 110 dangerous texts, each in every place it can stand, are saved as YAML and read back, and compared value by value with the numbers as written.

Tried once by hand, not part of the tests: 1,576 documents saved as YAML were read by js-yaml 4.3.3, yaml 2.9.1 and the YAML of Ruby (libyaml, version 1.1 of YAML). All texts, keys and lists came back the same, with one exception: Ruby takes the key `"<<"` for a merge key although it has quotes. Numbers such as `1E971`, too large for a computer, are text for js-yaml 4 and Ruby. A YAML file of 96 MB with 7.6 million values opened in Chromium.

Not tested: half surrogate pairs in YAML files for other programs. They are written as `\ud800`, which some refuse.
