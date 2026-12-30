import * as vscode from 'vscode';

// Any file system of VS Code. It only gives whole files.
export async function reader(uri) {
  let bytes = await vscode.workspace.fs.readFile(uri);
  return { read: async (from, to) => bytes.subarray(from, to), close() { bytes = null; } };
}
