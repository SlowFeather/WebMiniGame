import { z } from 'zod';

export const calendarSchema = z.strictObject({
  mode: z.literal('calendar'), at: z.int().min(0).max(23),
  shifts: z.array(z.int().min(0).max(23)).max(24)
});
export type Calendar = z.infer<typeof calendarSchema>;
export type Week = {
  width: number; names: string[]; roles: number[]; cost: number[]; busy: number[];
  goal: number[]; capacity: number[]; pairs: [number, number][];
};

export function agenda(week: Week, shifts: number[]) {
  const balance = week.goal.slice(), left = week.capacity.slice();
  const on = new Set(shifts);
  let invalid = shifts.length !== on.size;
  for (const i of shifts) {
    if (week.roles[i] === undefined || week.busy.includes(i)) { invalid = true; continue; }
    if (--balance[week.roles[i]] < 0) invalid = true;
    if ((left[i % week.width] -= week.cost[i]) < 0) invalid = true;
  }
  const missing = week.pairs.filter(([a, b]) => on.has(b) && !on.has(a));
  return { balance, left, invalid, missing, complete: !invalid && !missing.length && balance.every(x => x === 0) };
}

// A day has three possible engagements. A red thread ties a later engagement to
// preparation earlier in the week. Planning is reversible, including dependencies.
export function plan(week: Week, current: number[] = []) {
  const { width: w, roles, goal, capacity, busy } = week;
  const left = goal.slice(), slots = capacity.slice(), required = new Set(current);
  const selected = new Set<number>();
  const parents = new Map(week.pairs.map(([a, b]) => [b, a]));
  const later = roles.map((_, i) => goal.map((_, role) =>
    roles.slice(i).filter((v, j) => v === role && !busy.includes(j + i)).length));
  function search(i: number): boolean {
    if (i === roles.length) return left.every(v => !v);
    if (left.some((v, role) => v > later[i][role])) return false;
    const role = roles[i], day = i % w, cost = week.cost[i];
    if (!busy.includes(i) && slots[day] >= cost && left[role] > 0 &&
        (!parents.has(i) || selected.has(parents.get(i)!))) {
      slots[day] -= cost; left[role]--; selected.add(i);
      if (search(i + 1)) return true;
      slots[day] += cost; left[role]++; selected.delete(i);
    }
    return !required.has(i) && search(i + 1);
  }
  return search(0) ? Array.from(selected) : null;
}

export function weekOf(chapter: number, rank: number, rng: () => number): Week {
  const width = rank < 3 ? 4 : rank < 5 ? 5 : rank < 7 ? 6 : 7;
  const names = chapter < 10 ? ['上课', '谈心', '值日'] : chapter < 12 ? ['复习', '运动', '家务'] :
    chapter === 12 ? ['上课', '打工', '社团'] : chapter === 13 ? ['兼职', '看房', '还款'] :
    chapter === 14 ? ['勘察', '制图', '回访'] : chapter === 15 ? ['订席', '请柬', '搬家'] :
    chapter < 18 ? ['工作', '陪伴', '家务'] : chapter === 18 ? ['探视', '取物', '换班'] : ['散步', '会友', '修伞'];
  const roles = Array.from({ length: width * 3 }, (_, i) => (Math.floor(i / width) + i % width) % 3);
  const busy: number[] = [], goal = [0, 0, 0], capacity: number[] = [], selected: number[] = [];
  const cost = roles.map(() => 1 + Math.floor(rng() * 3)), pairs: [number, number][] = [];
  for (let day = 0; day < width; day++) {
    const first = Math.floor(rng() * 3);
    const take = [day + first * width];
    if (day % 3 !== 1) take.push(day + (first + (rng() < 0.5 ? 1 : 2)) % 3 * width);
    else busy.push(day + (first + 1) % 3 * width);
    for (const i of take) goal[roles[i]]++;
    selected.push(...take);
    capacity.push(take.reduce((sum, i) => sum + cost[i], 0) + +(rank < 3));
  }
  selected.sort((a, b) => a - b);
  const used = new Set<number>();
  for (let i = 0; i < roles.length && pairs.length < Math.floor(rank / 2); i++) {
    if (busy.includes(i) || used.has(i)) continue;
    const b = roles.findIndex((_, j) => j > i && j % width > i % width && !busy.includes(j) &&
      !used.has(j) && (!selected.includes(j) || selected.includes(i)));
    if (b >= 0) { pairs.push([i, b]); used.add(i); used.add(b); }
  }
  return { width, roles, goal, capacity, cost, pairs, busy, names };
}

export function calendarCell(width: number, i: number) {
  return { x: 0.5 + (i % width - (width - 1) / 2) * 0.94 / width,
    y: 0.415 + Math.floor(i / width) * 0.191 };
}
