import { Map as Maps, RNG } from 'rot-js';
import { z } from 'zod';

// A pane can be unmarked, sounding or crossed out in pencil. The targets, not a
// hidden bit pattern, define a correct recording.
export const scoreSchema = z.strictObject({
  mode: z.literal('score'), at: z.int().min(0).max(99),
  panes: z.array(z.int().min(0).max(2)).min(16).max(100),
  pencil: z.boolean()
});
export type Score = z.infer<typeof scoreSchema>;
export type Sheet = { width: number; notes: number[]; targets: number[]; fixed: number[] };

export function staff(sheet: Sheet, line: number) {
  const n = sheet.width;
  return Array.from({ length: n }, (_, i) => line < n ? line * n + i : i * n + line - n);
}
export function sums(sheet: Sheet, panes: number[]) {
  const counts = Array(sheet.width * 2).fill(0) as number[];
  panes.forEach((v, i) => {
    if (v !== 1) return;
    counts[Math.floor(i / sheet.width)] += sheet.notes[i];
    counts[sheet.width + i % sheet.width] += sheet.notes[i];
  });
  return counts;
}

// Propagate every forced note in both directions. If two possible transcriptions
// remain, the composer prints one more brass rivet before publishing the puzzle.
export function deduce(sheet: Sheet) {
  const marks = sheet.fixed.slice();
  const n = sheet.width;
  const lines = sheet.targets.map((target, line) => {
    const cells = staff(sheet, line), masks: number[] = [];
    for (let mask = 0; mask < 1 << n; mask++) {
      let total = 0;
      for (let k = 0; k < n; k++) if (mask >> k & 1) total += sheet.notes[cells[k]];
      if (total === target) masks.push(mask);
    }
    return { cells, masks };
  });
  let changed = true;
  while (changed) {
    changed = false;
    for (const line of lines) {
      let on = 0, off = 0;
      line.cells.forEach((i, k) => {
        if (marks[i] === 1) on |= 1 << k;
        if (marks[i] === 2) off |= 1 << k;
      });
      line.masks = line.masks.filter(v => (v & on) === on && !(v & off));
      if (!line.masks.length) throw Error('Conflicting score');
      const all = line.masks.reduce((a, b) => a & b);
      const any = line.masks.reduce((a, b) => a | b);
      line.cells.forEach((i, k) => {
        if (marks[i] || !(all >> k & 1) && (any >> k & 1)) return;
        marks[i] = all >> k & 1 ? 1 : 2;
        changed = true;
      });
    }
  }
  return marks;
}

export function compose(rank: number, rng: () => number) {
  const width = 4 + Math.floor(rank * 0.68);
  const notes = Array.from({ length: width ** 2 }, () => 1 + Math.floor(rng() * (rank < 3 ? 3 : rank < 6 ? 5 : 7)));
  const sheet: Sheet = { width, notes, targets: [], fixed: notes.map(() => 0) };
  const sound = notes.map(() => rng() < 0.51 ? 1 : 2);
  for (let row = 0; row < width; row++) {
    const start = row * width;
    sound[start + Math.floor(rng() * width)] = 1;
    if (sound.slice(start, start + width).every(x => x === 1)) sound[start] = 2;
  }
  sheet.targets = sums(sheet, sound);
  for (;;) {
    const cells = deduce(sheet).flatMap((v, i) => v ? [] : [i]);
    if (!cells.length) return sheet;
    const i = cells[Math.floor(rng() * cells.length)];
    sheet.fixed[i] = sound[i];
  }
}

const cell = z.int().min(0).max(120);
export const mirrorSchema = z.strictObject({
  mode: z.literal('mirror'), at: cell, echo: cell,
  history: z.array(z.tuple([cell, cell])).max(256)
});
export type Mirror = z.infer<typeof mirrorSchema>;
type Wing = { walls: number[]; root: number; target: number };
export type Pair = { width: number; wings: [Wing, Wing]; flip: boolean };

export function drift(pair: Pair, a: number, b: number, dir: number): [number, number] {
  const offsets = [1, pair.width, -1, -pair.width];
  const x = a + offsets[dir], y = b + offsets[pair.flip && !(dir % 2) ? dir ^ 2 : dir];
  return [pair.wings[0].walls[x] === 0 ? x : a, pair.wings[1].walls[y] === 0 ? y : b];
}

// Search the product of the two rooms. A wall in one room can be used to hold
// that traveller still while the other crosses the same row.
function reachable(pair: Pair, a: number, b: number, stop?: number) {
  const count = pair.width ** 2, start = a * count + b;
  const queue = [start], parent = new Map([[start, { from: -1, dir: -1 }]]);
  for (const key of queue) {
    if (key === stop) break;
    for (let dir = 0; dir < 4; dir++) {
      const [first, second] = drift(pair, Math.floor(key / count), key % count, dir);
      const next = first * count + second;
      if (!parent.has(next)) {
        parent.set(next, { from: key, dir });
        queue.push(next);
      }
    }
  }
  return { queue, parent, count };
}
export function mirrorRoute(pair: Pair, a: number, b: number) {
  const goal = pair.wings[0].target * pair.width ** 2 + pair.wings[1].target;
  const { parent } = reachable(pair, a, b, goal);
  const path: number[] = [];
  if (!parent.has(goal)) return null;
  for (let i = goal; parent.get(i)!.dir !== -1; i = parent.get(i)!.from) path.push(parent.get(i)!.dir);
  return path.reverse();
}
export function mirrors(seed: number, rank: number) {
  const width = rank <= 2 ? 7 : rank <= 5 ? 9 : 11;
  const old = RNG.getSeed(), state = RNG.getState();
  try {
    RNG.setSeed(seed);
    const wing = (first: boolean) => {
      const walls = Array<number>(width ** 2).fill(1);
      const maze = first ? new Maps.EllerMaze(width, width) : new Maps.DividedMaze(width, width);
      maze.create((x, y, wall) => walls[x + y * width] = wall);
      return { walls, root: (width - 2) * width + (first || rank < 4 ? 1 : width - 2), target: -1 };
    };
    const pair: Pair = { width, wings: [wing(true), wing(false)], flip: rank >= 4 };
    const [a, b] = pair.wings;
    const { queue, count } = reachable(pair, a.root, b.root);
    const exit = queue.reverse().find(key => Math.floor(key / count) !== a.root && key % count !== b.root)!;
    a.target = Math.floor(exit / count);
    b.target = exit % count;
    return pair;
  } finally { RNG.setSeed(old).setState(state); }
}
export function fitsMirror(pair: Pair, s: Mirror) {
  const trail: [number, number][] = [...s.history, [s.at, s.echo]];
  return trail.every(([a, b], i) => {
    if (pair.wings[0].walls[a] !== 0 || pair.wings[1].walls[b] !== 0) return false;
    if (!i) return s.history.length === 256 || a === pair.wings[0].root && b === pair.wings[1].root;
    const [x, y] = trail[i - 1];
    return (a !== x || b !== y) && [0, 1, 2, 3].some(dir => {
      const [u, v] = drift(pair, x, y, dir);
      return a === u && b === v;
    });
  });
}
