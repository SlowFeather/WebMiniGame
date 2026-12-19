import { z } from 'zod';

const index = z.int().min(0).max(95);
const spoke = z.int().min(0).max(15);
const rows = z.array(z.array(spoke).max(16)).max(6);
const layout = z.strictObject({
  sectors: z.int().min(8).max(16),
  gaps: rows.min(2),
  bridges: rows.min(1),
  knots: z.array(index).min(1).max(8),
  exit: index
});
type Layout = z.infer<typeof layout>;

// Clockwise motion of the disk brings the next counterclockwise sector under the pearl.
export function along(at: number, sectors: number, dir: number) {
  return at - at % sectors + (at % sectors + sectors + dir) % sectors;
}

function tracks(wheel: Layout) {
  const { sectors, gaps, bridges } = wheel;
  const total = gaps.length * sectors;
  const across = Array<number>(total).fill(-1);
  for (const [ring, row] of bridges.entries()) for (const slot of row) {
    const i = ring * sectors + slot;
    if (across[i] !== -1 || across[i + sectors] !== -1) throw Error('Overlapping bridges');
    across[i] = i + sectors;
    across[i + sectors] = i;
  }
  const arcs = Array.from({ length: total }, (_, i) =>
    !gaps[Math.floor(i / sectors)].includes(i % sectors));
  return { ...wheel, arcs, across, step: Math.PI * 2 / sectors };
}
export type Wheel = ReturnType<typeof tracks>;

export function neighbor(wheel: Wheel, at: number, dir: -1 | 0 | 1) {
  if (!dir) return wheel.across[at];
  const next = along(at, wheel.sectors, dir);
  return wheel.arcs[dir > 0 ? at : next] ? next : -1;
}

export const wheelLayout = layout.refine(spec => {
  const { gaps, bridges, knots, sectors, exit } = spec;
  if (bridges.length !== gaps.length - 1 || Math.floor(exit / sectors) !== gaps.length - 1 ||
      [...bridges, ...gaps].some(row => row.some(i => i >= sectors) || new Set(row).size !== row.length) ||
      new Set([0, exit, ...knots]).size !== knots.length + 2) return false;
  for (let r = 1; r < bridges.length; r++)
    if (bridges[r].some(i => bridges[r - 1].includes(i))) return false;
  const wheel = tracks(spec);
  if ([0, exit, ...knots].some(i => wheel.across[i] !== -1)) return false;
  const reachable = new Set([0]);
  for (const cell of reachable) for (const dir of [-1, 0, 1] as const) {
    const next = neighbor(wheel, cell, dir);
    if (next >= 0) reachable.add(next);
  }
  return reachable.size === wheel.arcs.length;
}, 'Expected linked rings, disjoint bridges, free knots and an outer exit');

export function makeWheel(rank: number, spec?: Layout) {
  if (spec) return tracks(spec);
  const rings = 3 + Math.floor(rank / 3);
  const sectors = 12;
  return tracks({
    sectors,
    gaps: Array.from({ length: rings }, (_, r) => [(rank + 5 * r) % sectors]),
    bridges: Array.from({ length: rings - 1 }, (_, r) => r % 2 ? [1, 7] : [4, 10]),
    knots: Array.from({ length: rings }, (_, r) => r * sectors + (r % 2 ? 2 : 8)),
    exit: rings * sectors - 1
  });
}

export const unwindSchema = z.strictObject({
  mode: z.literal('unwind'), cell: index, lit: z.int().min(0).max(255),
  offset: z.number().min(-0.5).max(0.5), coast: z.int().min(0).max(8),
  hop: z.int().min(-10).max(10)
});
export type Unwind = z.infer<typeof unwindSchema>;
export const unbound = (wheel: Wheel, s: Unwind) => s.lit === (1 << wheel.knots.length) - 1;
export const escaped = (wheel: Wheel, s: Unwind) => unbound(wheel, s) && s.cell === wheel.exit;

export function fitsWheel(wheel: Wheel, s: Unwind) {
  const knot = wheel.knots.indexOf(s.cell);
  return s.cell < wheel.arcs.length && s.lit < (1 << wheel.knots.length) &&
    (knot < 0 || !!(s.lit & 1 << knot)) &&
    (!s.hop || wheel.across[s.cell] === s.cell - Math.sign(s.hop) * wheel.sectors);
}

export function roll(wheel: Wheel, s: Unwind, turn: number, cross: boolean) {
  if (s.hop) s.hop -= Math.sign(s.hop);
  if (!turn && !cross) {
    if (s.coast) s.coast--;
    else s.offset = Math.abs(s.offset) < 0.01 ? 0 : s.offset * 0.66;
    return;
  }
  s.coast = 8;
  let delta = s.offset + turn / wheel.step;
  let cue: 'step' | 'take' | 'miss' | undefined;
  // A fast touch drag may span several sectors between ticks. Never skip a stop or a knot.
  while (Math.abs(delta) > 0.5) {
    const dir = delta > 0 ? 1 : -1;
    const next = neighbor(wheel, s.cell, dir);
    if (next < 0) {
      s.offset = 0;
      return cue === 'take' ? cue : 'miss';
    }
    s.cell = next;
    s.hop = 0;
    delta -= dir;
    cue ??= 'step';
    const knot = wheel.knots.indexOf(next);
    if (knot >= 0 && !(s.lit & 1 << knot)) { s.lit |= 1 << knot; cue = 'take'; }
    if (escaped(wheel, s)) { s.offset = 0; return 'clear'; }
  }
  s.offset = delta;
  if (cross) {
    const next = wheel.across[s.cell];
    if (next < 0) return cue === 'take' ? cue : 'miss';
    s.hop = 10 * Math.sign(next - s.cell);
    s.cell = next;
    s.offset = 0;
    return 'pulse';
  }
  return cue;
}
