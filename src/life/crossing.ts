import { Map as Maps, RNG } from 'rot-js';
import { z } from 'zod';

export const itinerary = z.array(z.tuple([z.string().min(1).max(12), z.string().min(1).max(65)])).min(2).max(9);
export const crossingSchema = z.strictObject({
  mode: z.literal('crossing'), at: z.int().min(0).max(224), weather: z.union([z.literal(0), z.literal(1)]),
  found: z.int().min(0).max(9), moves: z.int().min(0).max(1e7), arrived: z.int().min(0).max(1e7),
  rain: z.int().min(0).max(511).default(0)
});
type Crossing = z.infer<typeof crossingSchema>;

export function district(seed: number, rank: number, stops: z.infer<typeof itinerary>) {
  const width = rank <= 2 ? 9 : rank <= 5 ? 11 : 13;
  const walls = Array<number>(width * width).fill(1);
  const phase = Array<number>(walls.length).fill(-1);
  const previous = RNG.getState(), old = RNG.getSeed();
  const root = width * (width - 2) + 1, target = width * 2 - 2;
  const lights: number[] = [];
  try {
    RNG.setSeed(seed);
    new Maps.EllerMaze(width, width).create((x, y, value) => walls[y * width + x] = value);
    // Every intersection is all-weather. Changing the tide there cannot strand the player.
    const plazas: number[] = [];
    for (let y = 1; y < width - 1; y++) for (let x = 1; x < width - 1; x++) {
      const i = x + y * width;
      if ((x & 1) && (y & 1)) {
        if (i !== root && i !== target) plazas.push(i);
      } else if ((x + y) % 2) {
        if (walls[i] && RNG.getUniform() < 0.46) walls[i] = 0;
        if (!walls[i] && RNG.getUniform() < 0.48 + rank * 0.047) phase[i] = RNG.getUniformInt(0, 1);
      }
    }
    const remaining = RNG.shuffle(plazas);
    let from = root;
    const distance = (a: number, b: number) =>
      Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width));
    for (let i = 0; i < stops.length; i++) {
      const far = remaining.findIndex(v => distance(v, from) >= width * 0.61 && (i !== stops.length - 1 || distance(v, target) >= 4));
      from = remaining.splice(Math.max(0, far), 1)[0];
      lights.push(from);
    }
  } finally { RNG.setSeed(old).setState(previous); }
  return { width, walls, root, target, lights, phase, stops };
}
export type District = ReturnType<typeof district>;
export function visit(map: District, s: Crossing, next: number, action: boolean, tick: number) {
  if (action || next === s.at) {
    if (map.phase[s.at] !== -1) return 'miss';
    s.weather = s.weather === 0 ? 1 : 0;
    return 'pulse';
  }
  if (next < 0 || map.walls[next] !== 0 ||
      ![1, map.width].includes(Math.abs(next - s.at)) ||
      map.phase[next] !== -1 && map.phase[next] !== s.weather) return 'miss';
  s.at = next;
  s.moves++;
  if (next === map.lights[s.found]) {
    s.rain |= s.weather << s.found;
    s.found++;
    s.arrived = tick;
    return 'take';
  }
  if (next === map.target && s.found === map.stops.length) return 'clear';
  return 'step';
}
