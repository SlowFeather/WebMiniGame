import { cream, dot, drop, fill, ink, linear, ring, rose, sea, spark, stroke, sun, type Paint } from './art';
import { deduce, mirrorRoute, sums, type Mirror, type Pair, type Score, type Sheet } from './recording';
import { agenda, calendarCell, plan, type Calendar, type Week } from './calendar';

export function paintWeek(c: Paint, size: number, week: Week, s: Calendar, assist: boolean) {
  const { width, roles, names, goal, cost, pairs, busy } = week;
  const { left, balance, missing } = agenda(week, s.shifts);
  const guide = assist ? plan(week, s.shifts) : null;
  const hint = !assist ? -1 : guide ? guide.find(i => !s.shifts.includes(i)) : s.shifts[s.shifts.length - 1];
  const colors = [sun, sea, '#ffa4a0'];
  c.save(); c.translate(-size / 2, -size / 2); c.scale(size / 1000, size / 1000);
  c.beginPath(); c.roundRect(0, 11, 1000, 970, 12);
  fill(c, linear(c, 0, 1000, ['#3b2c48', '#1b3147', '#15485a'])); stroke(c, sun, 3);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const label = (text: string, x: number, y: number, px: number, color: string) => {
    c.fillStyle = color; c.font = `500 ${px}px "Microsoft YaHei",system-ui,sans-serif`; c.fillText(text, x, y);
  };
  for (let j = 0; j < 3; j++) {
    const x = 500 + (j - 1) * 309;
    label(`${names[j]}  ${goal[j] - balance[j]}/${goal[j]}`, x, 91, 44, colors[j]);
    c.fillStyle = colors[j]; c.fillRect(x - 113, 136, 226 * (1 - balance[j] / Math.max(1, goal[j])), 5);
  }
  const cells = roles.map((_, i) => calendarCell(width, i));
  for (let j = 0; j < width; j++) {
    const x = cells[j].x * 1000;
    label('周' + '一二三四五六日'[j], x, 203, 33, cream);
    label(`${left[j]}h`, x, 265, 46, left[j] ? sun : '#8498a4');
  }
  roles.forEach((role, i) => {
    const x = 1000 * cells[i].x, y = 1000 * cells[i].y, w = 858 / width;
    const on = s.shifts.includes(i);
    c.beginPath(); c.roundRect(x - w / 2, y - 74, w, 148, 7);
    fill(c, on ? colors[role] : busy.includes(i) ? '#152937' : '#2f5164');
    stroke(c, i === hint ? rose : s.at === i ? cream : '#97b6b65c', i === hint ? 10 : s.at === i ? 6 : 2);
    if (busy.includes(i)) label('休', x, y, 40, '#a1bdc9');
    else {
      label(names[role], x, y - 23, 39, on ? ink : colors[role]);
      label(`${cost[i]}h`, x, y + 31, 35, on ? ink : cream);
    }
  });
  for (const [a, b] of pairs) {
    const color = missing.some(([, j]) => b === j) ? rose : s.shifts.includes(a) ? sea : '#f4ae99';
    const x = cells[a].x * 1000, y = cells[a].y * 1000 - 74;
    const u = cells[b].x * 1000, v = cells[b].y * 1000 - 74;
    c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x, y - 36, u, v - 34, u, v); stroke(c, color, 5);
    dot(c, x, y, 9, color); spark(c, u, v, 20, color);
  }
  label(missing.length ? '还缺前置日程' : pairs.length ? '星芒要先有圆点' : '这一周', 500, 929, 36, missing.length ? rose : cream);
  c.restore();
}

const guides = new WeakMap<Sheet, number[]>();
export function paintScore(c: Paint, size: number, sheet: Sheet, state: Score, assist: boolean) {
  const n = sheet.width, unit = size / (n + 1);
  const totals = sums(sheet, state.panes);
  const { targets, notes, fixed } = sheet;
  if (assist && !guides.has(sheet)) guides.set(sheet, deduce(sheet));
  const hint = assist ? guides.get(sheet)!.findIndex((v, i) => (v === 1) !== (state.panes[i] === 1)) : -1;
  c.save(); c.translate(-size / 2, -size / 2);
  c.beginPath(); c.roundRect(-4, -4, size + 8, size + 8, 7);
  fill(c, linear(c, 0, size, ['#372942', '#10344a', '#215065'])); stroke(c, sun, 1.5);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const label = (text: string, x: number, y: number, color: string, ratio: number) => {
    c.fillStyle = color; c.font = `600 ${unit * ratio}px system-ui,sans-serif`;
    c.fillText(text, x, y, unit * 0.87);
  };
  for (let j = 0; j < targets.length; j++) {
    const x = (j < n ? 0.5 : j - n + 1.5) * unit, y = (j < n ? j + 1.5 : 0.5) * unit;
    const hit = totals[j] === targets[j], above = totals[j] > targets[j];
    if (hit) {
      dot(c, x, y, unit * 0.36, sea);
      label(String(targets[j]), x, y, ink, 0.39);
    } else {
      label(String(targets[j]), x, y - unit * 0.135, sun, 0.402);
      label(String(totals[j]), x, y + unit * 0.231, above ? rose : '#b8e7eb', 0.298);
    }
  }
  const center = unit * 0.5;
  ring(c, center, center, unit * 0.369, state.pencil ? sea : sun, 1.5);
  if (!state.pencil) drop(c, center, center, unit * 0.26, Math.PI, sun);
  else label('×', center, center, sea, 0.55);
  for (let i = 0; i < notes.length; i++) {
    const x = (i % n + 1.5) * unit, y = (Math.floor(i / n) + 1.5) * unit;
    const on = state.panes[i] === 1, marked = state.panes[i] === 2;
    c.beginPath(); c.roundRect(x - unit * 0.462, y - unit * 0.462, unit * 0.924, unit * 0.924, 3);
    fill(c, on ? '#ffcc82' : marked ? '#182b41' : '#386276');
    stroke(c, i === hint ? rose : state.at === i ? sea : on ? cream : '#90b5b677', state.at === i || hint === i ? 2.4 : 0.75);
    c.beginPath(); c.moveTo(x - 0.43 * unit, y - 0.43 * unit);
    c.lineTo(x + 0.43 * unit, y - 0.43 * unit); c.lineTo(x - 0.43 * unit, y + 0.24 * unit); fill(c, '#fff6c51e');
    label(String(notes[i]), x, y, on ? ink : marked ? '#95abab' : cream, 0.46);
    if (marked) {
      c.beginPath(); c.moveTo(x - unit * 0.3, y + unit * 0.3); c.lineTo(x + unit * 0.3, y - unit * 0.3); stroke(c, sea, 1.7);
    }
    if (fixed[i]) dot(c, x - 0.32 * unit, y - 0.32 * unit, unit * 0.075, on ? '#944243' : sun);
  }
  c.restore();
}

const hints = new WeakMap<Mirror, { key: number; dir: number }>();
export function paintMirrors(c: Paint, size: number, pair: Pair, s: Mirror, assist: boolean) {
  const n = pair.width, unit = size * 0.485 / n;
  const key = s.at * n ** 2 + s.echo;
  if (assist && hints.get(s)?.key !== key) hints.set(s, { key, dir: mirrorRoute(pair, s.at, s.echo)?.[0] ?? -1 });
  const hint = assist ? hints.get(s)?.dir : undefined;
  c.save(); c.scale(size / 1000, size / 1000);
  c.beginPath(); c.roundRect(-512, -340, 1024, 680, 17);
  fill(c, linear(c, -340, 340, ['#412942', '#182539', '#204b55'])); stroke(c, sun, 3);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '500 39px "Microsoft YaHei",system-ui,sans-serif';
  for (let side = 0; side < 2; side++) {
    const x = side ? 250 : -250;
    c.fillStyle = side ? sea : sun;
    c.fillText(side ? '回声' : '此刻', x, -285);
    c.fillText(side && pair.flip ? '←   →' : '→   ←', x, 285);
    for (const sign of [-1, 1]) {
      c.beginPath(); c.moveTo(x + sign * 76, -285); c.lineTo(x + sign * 206, -285); stroke(c, '#ffe5bd77', 2);
      spark(c, x + sign * 181, -285, 12, side ? sea : sun);
    }
  }
  if (hint !== undefined) {
    c.fillStyle = cream;
    c.fillText(['→', '↓', '←', '↑'][hint] ?? '↶', 0, 285);
  }
  c.restore();
  pair.wings.forEach(({ walls, target }, side) => {
    const shade = side ? sea : sun;
    const at = side ? s.echo : s.at;
    const x = (i: number) => (side ? 0.25 : -0.25) * size + (i % n - (n - 1) / 2) * unit;
    const y = (i: number) => (Math.floor(i / n) - (n - 1) / 2) * unit;
    for (let i = 0; i < walls.length; i++) {
      if (!walls[i]) continue;
      c.beginPath(); c.moveTo(x(i), y(i));
      if (walls[i + n]) c.lineTo(x(i), y(i + n));
      c.moveTo(x(i), y(i));
      if (i % n !== n - 1 && walls[i + 1]) c.lineTo(x(i + 1), y(i));
      stroke(c, side ? '#439aa1' : '#c66a72', unit * 0.55);
      stroke(c, shade, unit * 0.13);
    }
    c.beginPath();
    s.history.slice(-14).forEach(p => c.lineTo(x(p[side]), y(p[side])));
    c.lineTo(x(at), y(at)); stroke(c, shade + '72', unit * 0.17);
    ring(c, x(target), y(target), unit * 0.52, at === target ? sea : sun, 2.5);
    spark(c, x(target), y(target), unit * 0.34, sun);
    dot(c, x(at), y(at), unit * 0.396, shade);
    dot(c, x(at), y(at), unit * 0.19, cream);
  });
}
