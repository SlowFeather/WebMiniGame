import { Map as Maps, RNG } from 'rot-js';
import { z } from 'zod';

// The four low bits are thread ends, clockwise from east. The board stores no solution.
export const loomSchema = z.strictObject({
  mode: z.literal('loom'), at: z.int().min(0).max(99),
  spools: z.array(z.int().min(1).max(15)).min(9).max(100),
  moves: z.int().min(0).max(1e7)
});
export const rotateThread = (tile: number) => (tile << 1 & 15) | (tile >> 3);
export function spoolNeighbor(i: number, d: number, n: number) {
  if (d === 0) return i % n === n - 1 ? -1 : i + 1;
  if (d === 1) return i + n >= n * n ? -1 : i + n;
  if (d === 2) return i % n === 0 ? -1 : i - 1;
  return i < n ? -1 : i - n;
}
export function traceThread(tiles: number[], width: number, origin: number) {
  const lit = new Set([origin]);
  let loose = 0;
  for (const i of lit) {
    for (let d = 0; d < 4; d++) {
      if (!(tiles[i] & (1 << d))) continue;
      const other = spoolNeighbor(i, d, width);
      if (other !== -1 && tiles[other] & (1 << (d ^ 2))) lit.add(other);
      else loose++;
    }
  }
  return { lit, loose, done: lit.size === tiles.length && !loose };
}

export function makeLoom(seed: number, rank: number) {
  const width = Math.min(9, 3 + rank);
  const side = width * 2 + 1;
  const tiles = Array<number>(width ** 2).fill(0);
  const fixed: number[] = [];
  const saved = RNG.getState(), original = RNG.getSeed();
  try {
    RNG.setSeed(seed);
    const grid = rank % 2 ? new Maps.EllerMaze(side, side) : new Maps.DividedMaze(side, side);
    grid.create((x, y, wall) => {
      if (x === 0 || y === 0 || x === side - 1 || y === side - 1 || (x + y) % 2 !== 1) return;
      if (wall && (rank < 4 || RNG.getUniform() > 0.16)) return;
      const i = Math.floor((x - 1) / 2) + width * Math.floor((y - 1) / 2);
      const d = x % 2;
      tiles[i] |= 1 << d;
      tiles[i + (d ? width : 1)] |= 1 << (d + 2);
    });
    const origin = Math.floor(width / 2) * width + Math.floor(width / 2);
    const spools = tiles.map((tile, i) => {
      if (i === origin || tile === 15 || RNG.getUniform() < (rank < 3 ? 0.23 : 0.08)) {
        fixed.push(i);
        return tile;
      }
      for (let r = RNG.getUniformInt(0, 3); r > 0; r--) tile = rotateThread(tile);
      return tile;
    });
    if (traceThread(spools, width, origin).done) {
      const i = spools.findIndex((v, k) => v !== 15 && k !== origin);
      if (fixed.includes(i)) fixed.splice(fixed.indexOf(i), 1);
      spools[i] = rotateThread(spools[i]);
    }
    return { width, fixed, origin, spools };
  } finally { RNG.setSeed(original).setState(saved); }
}

export function fitsLoom(loom: ReturnType<typeof makeLoom>, spools: number[]) {
  return spools.length === loom.spools.length && spools.every((tile, i) => {
    let original = loom.spools[i];
    if (loom.fixed.includes(i)) return tile === original;
    for (let k = 0; k < 4; k++, original = rotateThread(original)) if (tile === original) return true;
    return false;
  });
}
