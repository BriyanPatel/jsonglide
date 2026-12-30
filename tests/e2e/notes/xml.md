## XML

`ui/xml.spec.js` reads 2,400 random files, two of three broken in one place, with our parser and with the one of Chromium, and compares what they hold, or whether both refuse them. Chromium differs from the standard in two points, which the test leaves out: it takes `</a>` inside the value of an attribute, and leaves entities within entities as they are there. `xmllint` agrees with us on both.

`core/xml.spec.js` saves 1,000 random files unchanged (the same bytes have to come back), with other values, and written anew, and reads each again. 500 random JSON documents go to XML and back.

Tried once by hand, not part of the tests:

- The W3C test suite for XML 1.0 (2013), without the tests for namespaces, for version 1.1 and for older editions. Of 932 files that must be read, 12 are refused, all for entities that stand for tags. Of 993 files that must be refused, 344 are read. Except for two empty files, a wrong encoding name and references to outside, all of these have their mistake in the document type or in another file, where we do not look.
- 1,868 XML files, drawings and property lists that lay on a Mac: all were read as Chromium reads them, except three, which are the points above and a wrong character in the address of a document type. All came back unchanged, except for the name of the encoding where it was not UTF-8.
- An XML file of 115 MB with 9.5 million values opened in Chromium, and came back unchanged when it was saved.
