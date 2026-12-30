export const format = {
  id: 'lines', name: 'Lines of text', ends: ['lines'], place: 10,
  save: 'Lines',
  fits: (head) => (head.startsWith('#lines') ? 1 : 0),
  options: [{ id: 'skip', label: 'Leave out empty lines', value: false }],
};
