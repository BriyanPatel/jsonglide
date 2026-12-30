// What follows the comments at the start. Not one expression for all of them: it would try every way
// to divide them when nothing fits.
function uncommented(head) {
  let at = 0;
  for (let end; /^\s*<!--/.test(head.slice(at, at + 200)) && (end = head.indexOf('-->', at)) > 0;) at = end + 3;
  return head.slice(at);
}

export const format = {
  id: 'xml', name: 'XML', place: 40, save: 'XML', source: true,
  ends: ['xml', 'svg', 'rss', 'atom', 'plist', 'xhtml', 'xsd', 'xsl', 'xslt', 'wsdl', 'gpx', 'kml', 'rdf', 'opml', 'xlf'],
  // A web page begins alike, but is rarely XML.
  fits: (head) => (/^\s*(<\?xml\s|<!DOCTYPE\s+(?!html\s*>))/.test(head) ? 1 : /^\s*<(?!html\b)[A-Za-z_][\w:.-]*(\s|\/?>)/i.test(uncommented(head)) ? 0.8 : 0),
  options: [
    { id: 'plist', label: 'Read the property list as its values', value: true },
    { id: 'remarks', label: 'Show comments and instructions', value: false },
  ],
};
