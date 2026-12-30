// The desktop.
import { disk } from './disk.js';
import * as shared from './extension.js';
import { reader } from './reader.js';

export const activate = (context) => shared.activate(context, (uri) => (uri.scheme === 'file' ? disk(uri.fsPath) : reader(uri)));
