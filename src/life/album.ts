import { z } from 'zod';

export const albumSchema = z.strictObject({
  mode: z.literal('album'), focus: z.int().min(0).max(8), rain: z.int().min(0).max(511),
  chosen: z.array(z.int().min(0).max(8)).max(9), weather: z.union([z.literal(0), z.literal(1)])
});
type Album = z.infer<typeof albumSchema>;
export function album(stops: [string, string][], rng: () => number) {
  const sequence = stops.map((_, i) => i);
  for (let i = sequence.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * i);
    [sequence[i], sequence[j]] = [sequence[j], sequence[i]];
  }
  return { sequence, stops };
}

export function arrange(book: ReturnType<typeof album>, s: Album, dir: number, action: boolean, tap?: number) {
  const n = book.sequence.length;
  if (action || tap === n) {
    s.weather = s.weather ? 0 : 1;
    return 'pulse';
  }
  if (dir === 3 || tap === n + 1) {
    const last = s.chosen.pop();
    if (last !== undefined) s.focus = last;
    return 'step';
  }
  if (dir === 0 || dir === 2) {
    s.focus = (s.focus + (dir === 0 ? 1 : n - 1)) % n;
    return 'step';
  }
  if (dir !== 1 && tap === undefined) return;
  const i = tap ?? s.focus;
  if (i >= n || s.chosen.includes(i)) return;
  s.focus = i;
  const index = s.chosen.length;
  if (book.sequence[i] !== index || ((s.rain >> index) & 1) !== s.weather) return 'miss';
  s.chosen.push(i);
  return s.chosen.length === n ? 'clear' : 'take';
}

export function albumLayout(n: number) {
  const columns = n <= 4 && n !== 3 ? 2 : 3;
  const rows = Math.ceil(n / columns);
  const tiles = Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / columns);
    const count = Math.min(columns, n - row * columns);
    return { x: 0.5 + (i % columns - (count - 1) / 2) * 0.318, y: 0.59 + (row - (rows - 1) / 2) * 0.21 };
  });
  return { tiles, weather: { x: 0.5, y: 0.133 }, undo: { x: 0.892, y: 0.133 } };
}

export function albumHit(n: number, x: number, y: number) {
  const { tiles, weather, undo } = albumLayout(n);
  if (Math.hypot(x - weather.x, y - weather.y) < 0.09) return n;
  if (Math.hypot(x - undo.x, y - undo.y) < 0.08) return n + 1;
  return tiles.findIndex(t => Math.abs(t.x - x) < 0.151 && Math.abs(t.y - y) < 0.098);
}
