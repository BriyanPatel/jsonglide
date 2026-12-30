// Messages of VS Code are not plain text: `[this](command:that)` in one becomes a link that runs a
// command. The name of a file and the text of an error may hold anything, so here they stay text.

import * as vscode from 'vscode';

export const plain = (text) => text.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').replaceAll('](', '] (');

export const info = (text, ...more) => vscode.window.showInformationMessage(plain(text), ...more);
export const warn = (text, ...more) => vscode.window.showWarningMessage(plain(text), ...more);
export const fail = (text, ...more) => vscode.window.showErrorMessage(plain(text), ...more);
