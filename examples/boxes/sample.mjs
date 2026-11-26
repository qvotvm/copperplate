import { HOPS, slip, random } from '../../kit/boxes.mjs';

// Synthetic sample rows for the boxes example. Ids, times and lines are made up; they record nothing.
// Twenty-five boxes on five columns. Slots follow creation order, so the field fills row by row from the back,
// and sample-23 lands front centre: its face can fill the frame without another box in the way.
export const COLUMNS = 5;
export const DURATION = 9;
const A = 3.9, E = 5.15;
export const TIMES = Object.freeze({ A, held: A + HOPS.A.duration, E, settled: E + HOPS.E.duration });
const early = new Set([2, 7, 11, 16]);
const created = i => 0.15 + 0.085 * i + 0.05 * random('sample', i, 0);
const removed = i => early.has(i) ? 2.75 + 0.18 * [...early].indexOf(i) : 6.1 + 2.1 * random('sample', i, 1);
export const LINES = Object.freeze(['$ cc -o hello hello.c', '$ ./hello', 'hello, box', '$ sha256sum hello', '9f2c41d7  hello', { text: 'exit 0', ink: 2 }]);
export const HERO = slip({ id: 'sample-23', label: 'sample 23', face: 'front', content: { lines: LINES }, created: created(22), build: 1.2, removed: E, dissolve: HOPS.E.withdraw });
export const ROWS = Object.freeze(Array.from({ length: 25 }, (_, i) => i === 22 ? HERO : Object.freeze({ id: `sample-${String(i + 1).padStart(2, '0')}`, created: created(i), removed: removed(i) })));
