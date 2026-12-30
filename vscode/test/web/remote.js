// Runs inside the extension host of VS Code for the web. It asks test/web/run.mjs what to do next and
// answers, so one test can use the interface like a person and look at the documents like a program.
const vscode = require('vscode');

exports.run = async () => {
  const base = 'http://localhost:3457';
  for (;;) {
    const { id, code, args } = await (await fetch(`${base}/next`)).json();
    if (id === 0) return;
    let answer;
    try { answer = { value: await new Function('vscode', 'args', `return (${code})(vscode, ...args)`)(vscode, args) }; } catch (error) { answer = { error: String(error?.stack ?? error) }; }
    await fetch(`${base}/answer/${id}`, { method: 'POST', body: JSON.stringify(answer) });
  }
};
