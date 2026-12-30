import * as shared from './extension.js';
import { reader } from './reader.js';

export const activate = (context) => shared.activate(context, reader);
