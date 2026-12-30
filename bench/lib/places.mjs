// Where things are. The clone of JSON Crack and the test files live outside the project, in the
// folder named by BENCH_WORK, because they are large and belong to others.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const work = process.env.BENCH_WORK ?? join(root, 'build/bench-work');
export const crack = join(work, 'jc');             // JSON Crack as it comes: at most 1,200 nodes
export const crackRaised = join(work, 'jc-raised'); // the same with NEXT_PUBLIC_NODE_LIMIT=1000000000
export const files = join(work, 'files');
export const results = join(root, 'bench/results');
