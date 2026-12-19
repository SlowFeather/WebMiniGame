import { z } from 'zod';

export const ribbonScore = z.strictObject({
  span: z.int().min(96).max(240),
  pins: z.array(z.int().min(-80).max(80)).min(3).max(64)
}).refine(score => score.pins[0] === 0 && score.pins.some(x => Math.abs(x) >= 35),
  'Start the ribbon at zero and include at least one bend');
type RibbonScore = z.infer<typeof ribbonScore>;
export const ribbonStage = z.strictObject({
  mode: z.literal('ribbon'), x: z.number().min(-1).max(1),
  aim: z.number().min(-1).max(1).nullable(),
  caught: z.int().min(0).max(240), stars: z.int().min(0).max(63)
});
type RibbonStage = z.infer<typeof ribbonStage>;

export function makeRibbon(rank: number, score?: RibbonScore) {
  const { pins, span } = score ?? {
    span: 158 - 6 * rank,
    pins: [0, 54, 0, -64, 32, 70, -46, -70, 26, 0, 66, -66, 0]
  };
  return { pins, span, duration: (pins.length - 1) * span, speed: 0.029,
    tolerance: 0.31 - rank * 0.012, required: Math.ceil(span * 0.56) };
}
export type Ribbon = ReturnType<typeof makeRibbon>;
export const ribbonRadius = (width: number, height: number) => Math.min(width * 0.397, height * 0.48);

export function threadAt({ pins, span, duration }: Ribbon, tick: number) {
  if (tick >= duration) return pins[pins.length - 1] / 100;
  const i = Math.floor(Math.max(0, tick) / span);
  const p = Math.max(0, tick) / span - i;
  return (pins[i] + (pins[i + 1] - pins[i]) * p * p * (3 - 2 * p)) / 100;
}

export function follow(ribbon: Ribbon, s: RibbonStage, tick: number, x: number, tap: number | undefined, magnet: boolean) {
  const target = threadAt(ribbon, tick);
  if (magnet || x) s.aim = null;
  else if (tap !== undefined && tap <= 1000) s.aim = tap / 500 - 1;
  const aim = magnet ? target : s.aim ?? s.x + x * ribbon.speed;
  s.x = Math.max(-1, Math.min(1, s.x + Math.min(ribbon.speed, Math.max(-ribbon.speed, aim - s.x))));
  if (magnet || Math.abs(target - s.x) <= ribbon.tolerance) s.caught++;
  if (tick % ribbon.span) return;
  const success = s.caught >= ribbon.required;
  s.caught = 0;
  if (success) s.stars++;
  return success ? 'take' : 'miss';
}

export function fitsRibbon(ribbon: Ribbon, s: RibbonStage, tick: number) {
  return tick <= ribbon.duration && s.stars <= Math.floor(tick / ribbon.span) &&
    s.caught <= tick % ribbon.span && Math.abs(s.x) <= tick * ribbon.speed + 1e-8;
}

const position = z.int().min(0).max(12);
const scoreSchema = z.strictObject({
  slots: z.int().min(7).max(13),
  marks: z.array(z.tuple([position, position, z.boolean()])).min(2).max(20)
});
export type Duet = z.infer<typeof scoreSchema>;
export const duetStage = z.strictObject({
  mode: z.literal('duet'), gold: position, jade: position, swapped: z.boolean(),
  beat: z.int().min(0).max(20), slide: z.int().min(0).max(9),
  fromGold: position, fromJade: position
});
export type DuetStage = z.infer<typeof duetStage>;

export function stride(slots: number, gold: number, jade: number, swapped: boolean, opposed: boolean, dir: number) {
  const clip = (at: number) => Math.min(slots - 1, Math.max(0, at));
  return [clip(gold + dir * (swapped ? 1 : 2)), clip(jade + dir * (swapped ? 2 : 1) * (opposed ? -1 : 1))];
}

// Search backwards from each seal. A player who overshoots must still be able to return.
function predecessors(slots: number, opposed: boolean) {
  const incoming = Array.from({ length: slots * slots }, () => [] as number[]);
  for (let at = 0; at < incoming.length; at++) {
    for (const dir of [-1, 1]) for (const swapped of [false, true]) {
      const [a, b] = stride(slots, at % slots, Math.floor(at / slots), swapped, opposed, dir);
      incoming[a + slots * b].push(at);
    }
  }
  return incoming;
}

export const duetScore = scoreSchema.refine(({ slots, marks }) => {
  const graphs = [predecessors(slots, false), predecessors(slots, true)];
  let previous = slots * (slots - 1);
  for (const [i, [a, b, opposed]] of marks.entries()) {
    const at = a + slots * b;
    if (a >= slots || b >= slots || at === previous || (a === b) !== (i === marks.length - 1)) return false;
    const reachable = new Set([at]);
    for (const key of reachable) for (const p of graphs[+opposed][key]) reachable.add(p);
    if (reachable.size !== slots * slots) return false;
    previous = at;
  }
  return true;
}, 'Use reachable, distinct consecutive pairs and merge only at the last seal');

export const defaultDuet: Duet = {
  slots: 9, marks: [[4, 6, true], [6, 2, true], [2, 1, false], [7, 4, false], [4, 4, true]]
};

export function fitsDuet(score: Duet, s: DuetStage) {
  if (s.beat > score.marks.length || Math.max(s.gold, s.jade, s.fromGold, s.fromJade) >= score.slots) return false;
  const target = score.marks[Math.min(s.beat, score.marks.length - 1)];
  return (s.gold === target[0] && s.jade === target[1]) === (s.beat === score.marks.length);
}

export function conduct(score: Duet, s: DuetStage, dir: number, swap: boolean) {
  if (s.slide) s.slide--;
  if (swap) { s.swapped = !s.swapped; return 'pulse'; }
  if (!dir) return;
  const [gold, jade, opposed] = score.marks[s.beat];
  const [a, b] = stride(score.slots, s.gold, s.jade, s.swapped, opposed, dir);
  if (a === s.gold && b === s.jade) return 'miss';
  s.fromGold = s.gold; s.fromJade = s.jade;
  s.gold = a; s.jade = b; s.slide = 9;
  if (a !== gold || b !== jade) return 'step';
  return ++s.beat === score.marks.length ? 'clear' : 'take';
}
