import { Map as Maps, RNG } from 'rot-js';
import { z } from 'zod';
import type { StoryPage } from './story';
import { balances, carry, carrySchema, ledger, ledgerSchema, roomAt } from './household';
import { crossingSchema, district, visit } from './crossing';
import { loomSchema, makeLoom, rotateThread, traceThread } from './loom';
import { album, albumSchema, arrange } from './album';
import { compose, drift, mirrors, mirrorSchema, scoreSchema, sums } from './recording';
import { agenda, calendarSchema, weekOf } from './calendar';
import { escaped, makeWheel, roll, unwindSchema } from './tidewheel';
import { conduct, defaultDuet, duetStage, follow, makeRibbon, ribbonStage } from './lightline';

export const TAU = Math.PI * 2;
export const clamp = (x: number, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
export function random(seed: number) {
  let state = seed | 0;
  return () => {
    state = Math.imul(1664525, state) + 1013904223 | 0;
    return (state >>> 0) / 4294967296;
  };
}
export const axes = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
export const direction = (x: number, y: number) => Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 2) : (y > 0 ? 1 : 3);
export const lane = (col: number) => (col - 1) * 0.76;
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const number = z.number().min(-1e7).max(1e7);
const counter = z.int().min(0).max(1e7);
const indices = z.array(counter).max(2500);
const cell = z.strictObject({ x: number, y: number, vx: number, vy: number, size: number });
const grid = { at: counter, path: indices };

export const stageSchema = z.discriminatedUnion('mode', [
  carrySchema, ledgerSchema, crossingSchema, loomSchema, albumSchema, scoreSchema, mirrorSchema, calendarSchema, unwindSchema,
  ribbonStage, duetStage,
  z.strictObject({ mode: z.literal('street'), at: z.int().min(0).max(5),
    done: z.array(z.int().min(0).max(5)).max(6) }),
  z.strictObject({ mode: z.literal('current'), x: number, row: counter, stars: counter }),
  z.strictObject({ mode: z.literal('undertow'), phase: z.int().min(0).max(1), row: counter, stars: counter }),
  z.strictObject({ mode: z.literal('shoal'), x: number, y: number, size: number, cells: z.array(cell).max(80), eaten: counter }),
  z.strictObject({ mode: z.literal('maze'), ...grid, lights: indices }),
  z.strictObject({ mode: z.literal('island'), ...grid }),
  z.strictObject({ mode: z.literal('knot'), turn: number, rings: counter, tension: number }),
  z.strictObject({ mode: z.literal('weave'), at: counter, bits: z.int().min(0).max(2 ** 25 - 1), moves: indices }),
  z.strictObject({ mode: z.literal('breath'), beats: counter, last: z.int().min(-1), streak: counter }),
  z.strictObject({ mode: z.literal('table'), x: number, row: counter, meals: counter }),
  z.strictObject({ mode: z.literal('prism'), ...grid, lights: indices })
]);
export type Stage = z.infer<typeof stageSchema>;
export type Input = { x: number; y: number; action: boolean; tap?: number; turn?: number };
export const neutral: Input = { x: 0, y: 0, action: false };
export type Cue = 'take' | 'miss' | 'step' | 'pulse' | 'clear' | 'retry' | 'choice' | `chime:${number}`;

// Each blocked row has at least one free lane; successive rows are separated by a full crossing time.
function tide(seed: number, rank: number) {
  const rng = random(seed);
  const rows = Array.from({ length: 22 + rank * 9 }, (_, i) => {
    const gap = i === 0 ? 2 : Math.floor(rng() * 3);
    const other = rng() < 0.5 ? (gap + 1) % 3 : (gap + 2) % 3;
    const twin = i > 2 && rng() < 0.21 + rank * 0.09;
    return { gap, blocked: [0, 1, 2].filter(c => c !== gap && (twin || c !== other)),
      star: i % 4 !== 3, phase: (i % 2) as 0 | 1 };
  });
  return { rows, spacing: 118 - rank * 6 };
}

function undertow(seed: number, rank: number) {
  const rng = random(seed);
  let phase: 0 | 1 = 1;
  const rows = Array.from({ length: 22 + rank * 9 }, (_, i) => {
    if (i > 0 && rng() > 0.28) phase = phase ? 0 : 1;
    return { gap: 1, blocked: [], star: i % 4 !== 3, phase };
  });
  return { rows, spacing: 118 - rank * 6 };
}

function labyrinth(seed: number, rank: number) {
  const width = 9 + rank * 2;
  const walls = new Array<number>(width * width).fill(1);
  const previous = RNG.getState();
  const oldSeed = RNG.getSeed();
  try {
    RNG.setSeed(seed);
    const generator = rank % 2 ? new Maps.EllerMaze(width, width) : new Maps.DividedMaze(width, width);
    generator.create((x, y, value) => walls[x + y * width] = value);
  } finally { RNG.setSeed(oldSeed).setState(previous); }
  const root = width * (width - 2) + 1;
  const target = 2 * width - 2;
  const deadEnds = walls.flatMap((w, i) => !w && i !== root && i !== target &&
    [1, -1, width, -width].filter(d => !walls[i + d]).length === 1 ? [i] : []);
  const lights = deadEnds.filter((_, i) => i % 2 === 0).slice(0, Math.min(5, rank - 1));
  return { width, walls, root, target, lights };
}

// A continuous ribbon folded over an island. Tile order is not exposed as part of the player's board.
function island(seed: number, rank: number) {
  const width = 4 + Math.floor(rank / 2);
  const rng = random(seed);
  const route: number[] = [];
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) route.push(width * y + (y % 2 ? x : width - x - 1));
  }
  // Backbite moves preserve a Hamiltonian path while varying turns, endpoints and holes.
  for (let i = 0; i < width * width * 8; i++) {
    if (rng() < 0.5) route.reverse();
    const end = route[0];
    const [dx, dy] = axes[Math.floor(rng() * 4)];
    if (end % width + dx < 0 || end % width + dx >= width) continue;
    const k = route.indexOf(end + dx + dy * width);
    if (k > 1) route.splice(0, k, ...route.slice(0, k).reverse());
  }
  const cells = route.slice(1, -Math.max(1, Math.floor(width / 2)));
  const walls = Array.from({ length: width * width }, (_, i) => +!cells.includes(i));
  return { width, walls, root: cells[0], target: cells[cells.length - 1], lights: [] as number[] };
}

export function switchMask(width: number, at: number) {
  let mask = 1 << at;
  for (const [dx, dy] of axes) {
    const x = at % width + dx, y = Math.floor(at / width) + dy;
    if (x >= 0 && x < width && y >= 0 && y < width) mask |= 1 << (x + y * width);
  }
  return mask;
}

export function level(page: StoryPage, seed: number) {
  const { mode, challenge: rank } = page;
  const houses = page.houses;
  const rng = random(seed);
  const room = mode === 'carry' ? roomAt(rank, page.room) : undefined;
  const book = mode === 'ledger' ? ledger(rank, rng, page.chapter) : undefined;
  const memory = mode === 'album' ? album(page.stops ?? [['起点', '出发'], ['终点', '回家']], rng) : undefined;
  const town = mode === 'crossing' ? district(seed, rank, page.stops ?? [
    ['屋檐', '在这里等雨停。'], ['旧伞', '雨没有停。伞却回到我手里。']
  ]) : undefined;
  const board = town ?? (room ? { root: room.state.player, width: room.board.width,
    walls: Array.from({ length: room.board.width * room.board.height }, (_, i) => +room.board.walls.includes(i)),
    lights: [...room.board.goals], target: -1 } :
    mode === 'island' ? island(seed, rank) : mode === 'maze' ? labyrinth(seed, rank) : undefined);
  const loom = mode === 'loom' ? makeLoom(seed, rank) : undefined;
  const sheet = mode === 'score' ? compose(rank, rng) : undefined;
  const week = mode === 'calendar' ? weekOf(page.chapter, rank, rng) : undefined;
  const wheel = mode === 'unwind' ? makeWheel(rank, page.wheel) : undefined;
  const ribbon = mode === 'ribbon' ? makeRibbon(rank, page.ribbon) : undefined;
  const duet = mode === 'duet' ? page.duet ?? defaultDuet : undefined;
  const pair = mode === 'mirror' ? mirrors(seed, rank) : undefined;
  const width = houses && mode === 'street' ? 3 : board?.width ?? loom?.width ?? sheet?.width ?? pair?.width ?? week?.width ?? (rank <= 2 ? 3 : rank <= 4 ? 4 : 5);
  const course = mode === 'current' ? tide(seed, rank) : mode === 'undertow' ? undertow(seed, rank) : undefined;
  const turns = Array.from({ length: 2 + rank }, (_, i) =>
    (i % 2 === 0 ? 1 : -1) * (1.1 + rng() * 1.9));
  const prismRng = random(seed ^ 0x4d3a91);
  const prismOrder = Array.from({ length: 15 }, (_, i) => i + 1);
  for (let i = prismOrder.length - 1; i > 0; i--) {
    const j = Math.floor(prismRng() * (i + 1));
    [prismOrder[i], prismOrder[j]] = [prismOrder[j], prismOrder[i]];
  }
  const targets = Array.from({ length: 4 + rank * 2 }, (_, i) => prismOrder[i % prismOrder.length]);
  const dishes = Array.from({ length: 6 + rank * 3 }, () => Math.floor(rng() * 3));
  const rhythm = makeRhythm(seed, rank);
  return { seed, rank, mode, board, width, course, turns, targets, dishes, room, book, town, loom, memory, sheet, pair, houses, week, rhythm, wheel,
    ribbon, duet, quota: 9 + rank * 4, interval: 152 - rank * 10, period: rhythm.beats[0].period };
}
export type Level = ReturnType<typeof level>;

export type RhythmBeat = { period: number; phase: number; pitch: number };
export type Rhythm = { tolerance: number; beats: RhythmBeat[] };

function makeRhythm(seed: number, rank: number): Rhythm {
  const rng = random(seed ^ 0x5eeda11);
  const count = 4 + rank * 2;
  const phases = [0.58, 0.72, 0.84, 0.64, 0.77, 0.51, 0.9, 0.68];
  const beats = Array.from({ length: count }, (_, i) => ({
    period: Math.max(72, 144 - rank * 7 + Math.floor((rng() - 0.5) * (12 + rank * 3))),
    phase: Math.max(0.34, Math.min(0.91, phases[(i + Math.floor(rng() * phases.length)) % phases.length] +
      (rng() - 0.5) * (0.035 + rank * 0.004))),
    pitch: [-5, 0, 3, 7, 10, 12][Math.floor(rng() * 6)]
  }));
  return { tolerance: Math.max(0.075, 0.145 - rank * 0.008), beats };
}

export function rhythmBeat(l: Level, tick: number) {
  const length = l.rhythm.beats.length;
  const cycleLength = l.rhythm.beats.reduce((sum, beat) => sum + beat.period, 0);
  const era = Math.floor(tick / cycleLength);
  const local = tick - era * cycleLength;
  let start = era * cycleLength;
  for (let i = 0; i < l.rhythm.beats.length; i++) {
    const beat = l.rhythm.beats[i];
    if (local < start - era * cycleLength + beat.period)
      return { index: i, cycle: era * length + i, start, beat, phase: (tick - start) / beat.period };
    start += beat.period;
  }
  const last = l.rhythm.beats[l.rhythm.beats.length - 1];
  return { index: length - 1, cycle: era * length + length - 1, start, beat: last, phase: 1 };
}

export function newStage(l: Level): Stage {
  const rng = random(l.seed);
  const { mode, board, width, rank } = l;
  switch (mode) {
    case 'calendar': return { mode, at: 0, shifts: [] };
    case 'street': return { mode, at: 0, done: [] };
    case 'score': return { mode, at: l.sheet!.fixed.indexOf(0), panes: l.sheet!.fixed.slice(), pencil: false };
    case 'mirror': return { mode, at: l.pair!.wings[0].root, echo: l.pair!.wings[1].root, history: [] };
    case 'album': return { mode, focus: 0, chosen: [], rain: 0, weather: 0 };
    case 'loom': return { mode, at: l.loom!.origin, spools: [...l.loom!.spools], moves: 0 };
    case 'crossing': return { mode, at: board!.root, weather: 0, found: 0, moves: 0, arrived: 0, rain: 0 };
    case 'carry': return { mode, layout: l.room!.layout, at: board!.root, boxes: [...l.room!.state.boxes], history: [] };
    case 'ledger': return { mode, focus: 0, allocations: [] };
    case 'current': return { mode, x: 0, row: 0, stars: 0 };
    case 'undertow': return { mode, phase: 0, row: 0, stars: 0 };
    case 'ribbon': return { mode, x: 0, aim: null, caught: 0, stars: 0 };
    case 'duet': return { mode, gold: 0, jade: l.duet!.slots - 1, swapped: false, beat: 0,
      fromGold: 0, fromJade: l.duet!.slots - 1, slide: 0 };
    case 'shoal': {
      const cells = Array.from({ length: 22 + 3 * rank }, (_, i) => {
        const a = rng() * TAU, r = 0.22 + rng() * 0.65;
        const speed = 0.06 + rng() * (0.13 + rank * 0.02);
        const dir = rng() * TAU;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: Math.cos(dir) * speed,
          vy: Math.sin(dir) * speed, size: i % 4 === 0 ? 0.072 + rng() * 0.06 : 0.016 + rng() * 0.021 };
      });
      return { mode, x: 0, y: 0, size: 0.042, cells, eaten: 0 };
    }
    case 'island': return { mode, at: board!.root, path: [board!.root] };
    case 'maze': return { mode, at: board!.root, path: [board!.root], lights: [...board!.lights] };
    case 'knot': return { mode, turn: 0, rings: 0, tension: 0 };
    case 'unwind': return { mode, cell: 0, lit: 0, offset: 0, coast: 0, hop: 0 };
    case 'breath': return { mode, beats: 0, last: -1, streak: 0 };
    case 'weave': {
      let bits = 0;
      for (let i = 0; i < rank + 2; i++) bits ^= switchMask(width, Math.floor(rng() * width * width));
      return { mode, bits: bits || switchMask(width, 0), at: Math.floor(width * width / 2), moves: [] };
    }
    case 'table': return { mode, x: 0, meals: 0, row: 0 };
    case 'prism': return { mode, at: 0, path: [0], lights: [...l.targets] };
  }
}

export function progress(l: Level, s: Stage, tick = 0) {
  switch (s.mode) {
    case 'calendar': {
      const { missing } = agenda(l.week!, s.shifts);
      return (s.shifts.length - missing.length) / l.week!.goal.reduce((a, b) => a + b, 0);
    }
    case 'street': return s.done.length / l.houses!.length;
    case 'score': return sums(l.sheet!, s.panes).filter((v, i) => l.sheet!.targets[i] === v).length / (2 * l.width);
    case 'mirror': return (+(s.at === l.pair!.wings[0].target) + +(s.echo === l.pair!.wings[1].target)) / 2;
    case 'album': return s.chosen.length / l.memory!.stops.length;
    case 'loom': {
      const { lit, done } = traceThread(s.spools, l.width, l.loom!.origin);
      return done ? 1 : (lit.size - 1) / s.spools.length;
    }
    case 'crossing': return (s.found + +(s.at === l.board!.target && s.found === l.town!.stops.length)) / (l.town!.stops.length + 1);
    case 'carry': return s.boxes.filter(i => l.board!.lights.includes(i)).length / s.boxes.length;
    case 'ledger': return s.allocations.length / l.book!.slips.length;
    case 'current': return s.row / l.course!.rows.length;
    case 'undertow': return s.row / l.course!.rows.length;
    case 'ribbon': return tick / l.ribbon!.duration;
    case 'duet': return s.beat / l.duet!.marks.length;
    case 'shoal': return s.eaten / (l.quota + 1);
    case 'maze': return (l.board!.lights.length - s.lights.length) / (l.board!.lights.length + 1);
    case 'island': return (s.path.length - 1) / (l.board!.walls.filter(w => !w).length - 1);
    case 'knot': return s.rings / l.turns.length;
    case 'unwind': return escaped(l.wheel!, s) ? 1 :
      l.wheel!.knots.filter((_, i) => s.lit & 1 << i).length / (l.wheel!.knots.length + 1);
    case 'weave': return 1 - (s.bits.toString(2).split('1').length - 1) / (l.width * l.width);
    case 'breath': return s.beats / l.rhythm.beats.length;
    case 'table': return s.meals / l.dishes.length;
    case 'prism': return 1 - s.lights.length / l.targets.length;
  }
}

export const rowTick = (i: number, spacing: number) => 215 + i * spacing;
export const dishAt = (seed: number, i: number, column: number) => (Math.floor(random(seed + i * 11357)() * 3) + column) % 3;
export const breathPhase = (tick: number, period: number) => (tick % period) / period;
export const twist = (l: Level, s: Extract<Stage, { mode: 'knot' }>) =>
  angle(s.turn + l.turns.slice(0, s.rings + 1).reduce((a, b) => a + b, 0));
export const core = (tick: number) => ({ x: Math.sin(tick / 134) * 0.55, y: -0.5 + Math.cos(tick / 119) * 0.17 });
export const stepTo = (at: number, dir: number, n: number) => {
  const [dx, dy] = axes[dir];
  const x = at % n + dx, y = Math.floor(at / n) + dy;
  return x < 0 || x >= n || y < 0 || y >= n ? -1 : y * n + x;
};

export class Round {
  stage: Stage;
  tick = 0;
  health = 3;
  hurt = 0;
  shield = 0;
  cooldown = 0;
  glow = 0;
  repeat = 0;
  lastDirection = -1;
  constructor(readonly map: Level, readonly sound: (cue: Cue) => void = () => {}) { this.stage = newStage(map); }

  private miss(damage: boolean) {
    if (this.hurt || this.shield) return;
    this.hurt = damage ? 80 : 24;
    if (damage) this.health--;
    this.sound('miss');
  }
  private take() { this.glow = 26; this.sound('take'); }
  private pulse() {
    this.shield = 44;
    this.cooldown = 235;
    this.sound('pulse');
  }
  private move(dir: number, action: boolean, tap?: number, turn = 0) {
    const s = this.stage, l = this.map;
    if (s.mode === 'duet') {
      const d = tap === 0 ? -1 : tap === 1 ? 1 : dir === 0 ? 1 : dir === 2 ? -1 : 0;
      const result = conduct(l.duet!, s, d, action || dir === 1 || dir === 3);
      if (result === 'take') this.take();
      else if (result === 'miss') this.miss(false);
      else if (result && result !== 'clear') this.sound(result);
      return result === 'clear';
    }
    if (s.mode === 'album') {
      const result = arrange(l.memory!, s, dir, action, tap);
      if (result === 'take') this.take();
      else if (result === 'miss') this.miss(false);
      else if (result && result !== 'clear') this.sound(result);
      return result === 'clear';
    }
    if (s.mode === 'ledger') {
      if (dir === 3 || action) {
        if (s.allocations.length) s.focus = s.allocations.pop()!;
        this.sound('step');
      } else if (tap !== undefined || dir === 1) {
        if (tap !== undefined && tap > 2) return false;
        s.focus = tap ?? s.focus;
        const book = l.book!;
        if (balances(book, s)[s.focus] < book.slips[s.allocations.length]) this.miss(false);
        else { s.allocations.push(s.focus); this.take(); }
        return s.allocations.length === book.slips.length;
      } else if (dir >= 0) { s.focus = (s.focus + (dir === 0 ? 1 : 2)) % 3; this.sound('step'); }
      return false;
    }
    if (s.mode === 'unwind') {
      const wheel = l.wheel!;
      const spin = dir === 0 ? 1 : dir === 2 ? -1 : 0;
      const cue = roll(wheel, s, turn || (spin ? (spin - s.offset) * wheel.step : 0), action || dir === 1 || dir === 3);
      if (cue === 'take') this.take();
      else if (cue === 'miss') this.miss(false);
      else if (cue && cue !== 'clear') this.sound(cue);
      return cue === 'clear';
    }
    if (!('at' in s)) return false;
    if (s.mode === 'street') {
      const n = l.houses!.length;
      if (tap !== undefined && tap >= n) return false;
      if (action || tap === s.at) {
        if (s.done.length === n) return true;
        if (s.done.includes(s.at)) { this.miss(false); return false; }
        return true;
      }
      if (tap !== undefined || dir >= 0) {
        const dx = n <= 4 ? 2 : 3;
        s.at = tap ?? (s.at + [1, dx, -1, -dx][dir] + n) % n;
        this.sound('step');
      }
      return false;
    }
    if (s.mode === 'prism') {
      if (dir < 0 && tap === undefined && !action) return false;
      const axis = tap === undefined ? (action ? 3 : dir) : Math.log2(tap ^ s.at);
      if (!Number.isInteger(axis) || axis < 0 || axis > 3) return false;
      s.at ^= 1 << axis;
      s.path.push(s.at);
      if (s.path.length > 16) s.path.shift();
      if (s.at === s.lights[0]) { s.lights.shift(); this.take(); }
      else this.sound('step');
      return !s.lights.length;
    }
    const n = l.width;
    const next = tap ?? (dir >= 0 ? stepTo(s.at, dir, n) : -1);
    if (s.mode === 'calendar') {
      if (next >= n * 3) return false;
      if (next >= 0) s.at = next;
      if (tap === undefined && !action) return false;
      const proposed = s.shifts.includes(s.at) ? s.shifts.filter(v => v !== s.at) : [...s.shifts, s.at];
      const result = agenda(l.week!, proposed);
      if (result.invalid) { this.miss(false); return false; }
      this.sound(proposed.length > s.shifts.length ? 'take' : 'step');
      s.shifts = proposed;
      return result.complete;
    }
    if (s.mode === 'score') {
      if (tap === n * n) { s.pencil = !s.pencil; this.sound('pulse'); return false; }
      if (next >= n * n) return false;
      if (next >= 0) s.at = next;
      if (!action && tap === undefined) return false;
      if (l.sheet!.fixed[s.at]) { this.miss(false); return false; }
      const mark = s.pencil ? 2 : 1;
      s.panes[s.at] = s.panes[s.at] === mark ? 0 : mark;
      this.sound(s.panes[s.at] === 1 ? 'take' : 'step');
      return progress(l, s) === 1;
    }
    if (s.mode === 'mirror') {
      if (action) {
        const last = s.history.pop();
        if (last) [s.at, s.echo] = last;
        this.sound('step');
        return false;
      }
      const heading = tap ?? dir;
      if (heading < 0 || heading > 3) return false;
      const [a, b] = drift(l.pair!, s.at, s.echo, heading);
      if (a === s.at && b === s.echo) { this.miss(false); return false; }
      s.history.push([s.at, s.echo]);
      if (s.history.length > 256) s.history.shift();
      s.at = a; s.echo = b;
      const arrived = progress(l, s);
      this.sound(arrived ? 'take' : 'step');
      return arrived === 1;
    }
    if (s.mode === 'loom') {
      if (next >= n * n) return false;
      if (next >= 0) s.at = next;
      if (tap === undefined && !action) return false;
      if (l.loom!.fixed.includes(s.at)) { this.miss(false); return false; }
      const old = traceThread(s.spools, n, l.loom!.origin);
      s.spools[s.at] = rotateThread(s.spools[s.at]);
      s.moves++;
      const after = traceThread(s.spools, n, l.loom!.origin);
      if (after.lit.size > old.lit.size) this.take();
      else this.sound('step');
      return after.done;
    }
    if (s.mode === 'crossing') {
      if (!action && tap === undefined && dir < 0) return false;
      const result = visit(l.town!, s, next, action, this.tick);
      if (result === 'take') this.take();
      else if (result === 'miss') this.miss(false);
      else if (result !== 'clear') this.sound(result);
      return result === 'clear';
    }
    if (s.mode === 'carry') {
      if (dir < 0 && tap === undefined && !action) return false;
      const result = carry(l.room!, s, next, action);
      if (result === 'miss') this.miss(false);
      else if (result === 'take') this.take();
      else if (result === 'step') this.sound('step');
      return result === 'clear';
    }
    if (s.mode === 'weave') {
      if (next >= 0 && next < n * n) s.at = next;
      if (action || tap !== undefined) {
        s.bits ^= switchMask(n, s.at);
        s.moves.push(s.at);
        if (s.moves.length > 200) s.moves.shift();
        this.take();
      }
      return s.bits === 0;
    }
    if (action && s.path.length > 1) {
      s.path.pop();
      s.at = s.path[s.path.length - 1];
      this.sound('step');
      return false;
    }
    const board = l.board!;
    if (next < 0 || board.walls[next] !== 0 || !axes.some((_, i) => stepTo(s.at, i, n) === next)) return false;
    const previous = s.path.indexOf(next);
    if (s.mode === 'island' && previous !== -1 && previous !== s.path.length - 2) { this.miss(false); return false; }
    if (previous !== -1) s.path.length = previous + 1;
    else s.path.push(next);
    s.at = next;
    if (s.mode === 'maze' && s.lights.includes(next)) {
      s.lights.splice(s.lights.indexOf(next), 1);
      this.take();
    } else this.sound('step');
    return s.at === board.target && (s.mode === 'maze' ? s.lights.length === 0 : progress(l, s) === 1);
  }

  /** Exactly one 60 Hz simulation tick. No wall clock, display size or rendering state enters the rules. */
  step(input: Input): boolean {
    const s = this.stage, l = this.map;
    const { x, y, action, tap } = input;
    const t = ++this.tick;
    if (this.hurt) this.hurt--;
    if (this.shield) this.shield--;
    if (this.cooldown) this.cooldown--;
    if (this.glow) this.glow--;
    if ((s.mode === 'current' || s.mode === 'shoal' || s.mode === 'ribbon') && action && !this.cooldown) this.pulse();
    switch (s.mode) {
      case 'ribbon': {
        const result = follow(l.ribbon!, s, t, x, tap, !!this.shield);
        if (result === 'miss') this.miss(true);
        else if (result === 'take') {
          this.take();
          if (s.stars % 5 === 0) this.health = Math.min(3, this.health + 1);
        }
        return t === l.ribbon!.duration;
      }
      case 'current': {
        const course = l.course!;
        s.x = clamp(s.x + x * 0.038, -0.84, 0.84);
        if (t >= rowTick(s.row, course.spacing)) {
          const gate = course.rows[s.row++];
          if (gate.blocked.some(c => Math.abs(s.x - lane(c)) < 0.41)) this.miss(true);
          if (gate.star && Math.abs(s.x - lane(gate.gap)) < 0.32) {
            s.stars++;
            if (s.stars % 7 === 0) this.health = Math.min(3, this.health + 1);
            this.take();
          }
        }
        return s.row === course.rows.length;
      }
      case 'undertow': {
        const course = l.course!;
        if (action) {
          s.phase = s.phase ? 0 : 1;
          this.sound('pulse');
        }
        if (t >= rowTick(s.row, course.spacing)) {
          const gate = course.rows[s.row++];
          if (s.phase !== gate.phase) this.miss(true);
          else if (gate.star) {
            s.stars++;
            if (s.stars % 7 === 0) this.health = Math.min(3, this.health + 1);
            this.take();
          }
        }
        return s.row === course.rows.length;
      }
      case 'shoal': {
        const stride = (this.shield ? 1.75 : 1) * 0.012 / Math.max(1, Math.hypot(x, y));
        s.x += stride * x;
        s.y += stride * y;
        const scale = Math.max(1, Math.hypot(s.x, s.y) / (1 - s.size));
        s.x /= scale; s.y /= scale;
        for (const c of s.cells) {
          c.x += c.vx / 60;
          c.y += c.vy / 60;
          const dot = c.vx * c.x + c.vy * c.y;
          const r2 = c.x * c.x + c.y * c.y;
          if (r2 > (1 - c.size) ** 2 && dot > 0) {
            c.vx -= 2 * dot * c.x / r2;
            c.vy -= 2 * dot * c.y / r2;
          }
          if (Math.hypot(c.x - s.x, c.y - s.y) > s.size + c.size * 0.6) continue;
          if (c.size > s.size) { this.miss(true); continue; }
          if (s.eaten >= l.quota) continue;
          this.take();
          s.eaten++;
          s.size = 0.042 + s.eaten / l.quota * 0.067;
          const a = Math.atan2(-s.y, -s.x) + Math.sin(t);
          c.x = 0.78 * Math.cos(a); c.y = 0.78 * Math.sin(a);
          c.size = 0.019 + 0.014 * Math.abs(Math.cos(t));
        }
        const egg = core(t);
        return s.eaten >= l.quota && Math.hypot(s.x - egg.x, s.y - egg.y) < 0.145;
      }
      case 'knot': {
        s.turn = angle(s.turn + (x - y * 0.5) * 0.042 + (input.turn ?? 0));
        const aligned = Math.abs(twist(l, s)) < 0.275;
        s.tension = clamp(s.tension + (aligned ? (action ? 1 : 0.027) : -0.072), 0, 1);
        if (s.tension >= 1) { s.rings++; s.tension = 0; this.take(); }
        else if (action) this.miss(false);
        return s.rings === l.turns.length;
      }
      case 'breath': {
        const current = rhythmBeat(l, t);
        if (action && s.last !== current.cycle) {
          s.last = current.cycle;
          if (Math.abs(current.phase - current.beat.phase) < l.rhythm.tolerance) {
            s.beats++; s.streak++; this.glow = 26;
            this.sound(`chime:${current.beat.pitch}`);
          } else { s.streak = 0; this.miss(false); }
        }
        return s.beats >= l.rhythm.beats.length;
      }
      case 'table': {
        s.x = clamp(s.x + x * 0.037, -0.84, 0.84);
        if (t >= rowTick(s.row, l.interval)) {
          const index = Math.round(s.x / 0.76) + 1;
          if (dishAt(l.seed, s.row, index) === l.dishes[s.meals] && Math.abs(s.x - lane(index)) < 0.33) {
            s.meals++; this.take();
          } else this.miss(false);
          s.row++;
        }
        return s.meals >= l.dishes.length;
      }
      default: {
        const dir = Math.max(Math.abs(x), Math.abs(y)) < 0.34 ? -1 : direction(x, y);
        if (this.repeat) this.repeat--;
        const moved = dir !== -1 && (!this.repeat || this.lastDirection !== dir);
        this.lastDirection = dir;
        if (moved) this.repeat = l.mode === 'maze' ? 8 : 15;
        return this.move(moved ? dir : -1, action, tap, input.turn);
      }
    }
  }
}
