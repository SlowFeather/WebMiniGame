import { cream, dot, drop, fill, glow, ink, linear, ring, rose, sea, spark, stroke, sun, type Paint } from './art';
import { ribbonRadius, stride, threadAt } from './lightline';
import { clamp, TAU, type Round } from './levels';

function crescent(c: Paint, x: number, y: number, r: number, color: string, shadow: string) {
  dot(c, x, y, r, color);
  dot(c, x - r * 0.23, y - r * 0.22, r * 0.72, shadow);
}

// Paint once into the valley plate. The sun stays in place as the tide turns to night.
export function paintLightSky(c: Paint, w: number, h: number, mode: 'undertow' | 'ribbon' | 'duet') {
  const twilight = mode === 'ribbon', eclipse = mode === 'duet';
  const cx = w / 2, cy = h * 0.255, radius = Math.min(w * 0.156, h * 0.119);
  c.save();
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = linear(c, 0, h, twilight ? ['#8757a4', '#ffc6a6', '#9eb6db'] :
    eclipse ? ['#34377e', '#5587ae', '#69d9d8'] : ['#b796b3', '#ffded1', '#6dcfcc']);
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'source-over';
  if (twilight || eclipse) {
    const r = radius * (eclipse ? 0.92 : 0.84);
    glow(c, cx, cy, radius * 2.14, eclipse ? '#79f6eabf' : '#fdb676b5');
    dot(c, cx, cy, r, linear(c, cy - r, cy + r, [cream, sun, '#f38168']));
    const shade = eclipse ? '#222956' : '#924973';
    const x = cx - r * (eclipse ? 0.16 : 0.61), y = cy - r * (eclipse ? 0.12 : 0.42);
    dot(c, x, y, r * 0.88, linear(c, y - r, y + r, [shade, eclipse ? '#264769' : '#cc636f']));
    ring(c, x, y, r * 0.88, eclipse ? '#80eddc' : '#ffb784', 1.2);
    c.translate(cx, cy); c.rotate(-0.21);
    for (let i = 0; i < 2; i++) {
      c.beginPath();
      c.ellipse(0, 0, r * (1.72 + i * 0.17), r * (0.32 + i * 0.07), 0, -0.29, Math.PI + 0.29);
      stroke(c, i ? '#fffcda8f' : cream, i ? 0.8 : 1.4);
    }
    spark(c, -r * 1.68, r * 0.08, r * 0.13);
    spark(c, r * 1.86, r * 0.08, r * 0.09, sun);
    spark(c, -r * 0.24, -r * 0.08, r * 0.19, eclipse ? sea : cream);
  }
  c.restore();
}

export function paintRibbon(c: Paint, w: number, h: number, round: Round) {
  const s = round.stage;
  if (s.mode !== 'ribbon') return;
  const { tick, shield } = round, ribbon = round.map.ribbon!;
  const { span, duration, tolerance, required } = ribbon;
  const radius = ribbonRadius(w, h), unit = Math.min(w, h);
  const horizon = h * 0.413, y = Math.min(h * 0.677, w <= 680 && h > 600 ? h - 217 : h * 0.677);
  const focus = w / 2, length = span * 3.2;
  const near = Math.min(1, (duration - tick) / length);
  const project = (p: number, offset: number) => {
    const scale = (1 - p) ** 1.45;
    const side = threadAt(ribbon, tick + p * length) + offset;
    return [focus + radius * side * scale, horizon + scale * (y - horizon)] as const;
  };
  const player = focus + radius * s.x, target = project(0, 0)[0];
  const lit = Math.abs(s.x - threadAt(ribbon, tick)) <= tolerance || shield > 0;
  const r = Math.max(9, unit * 0.022);
  const edge = (dir: number, reverse: boolean) => {
    for (let i = 0; i <= 96; i++) c.lineTo(...project((reverse ? 96 - i : i) * near / 96, tolerance * dir));
  };
  c.save();
  c.fillStyle = linear(c, horizon, h, ['#52325000', '#16335778', '#07334699']);
  c.fillRect(0, horizon, w, h - horizon);
  c.beginPath(); edge(-1, false); edge(1, true); c.closePath();
  fill(c, linear(c, horizon, y, ['#ffeaab61', '#773255af', '#152d4cd9']));
  stroke(c, '#ffe9a8', 2);
  for (const sign of [-1, 1]) {
    c.beginPath(); edge(0.86 * sign, false); stroke(c, '#ffcb8175', 1);
    c.beginPath(); edge(1.14 * sign, false); stroke(c, '#fff4b571', 1);
  }
  c.beginPath(); edge(0, false);
  stroke(c, '#ffb45c6e', 8); stroke(c, '#ffe288', 3.5); stroke(c, cream, 1.2);
  for (let i = 0; i < 56; i++) {
    const p = ((i + 1) * 0.723 - tick / length % 1 + 1) % 1;
    if (p > near) continue;
    const [x, py] = project(p, (i % 2 ? 1 : -1) * tolerance * (1.05 + i % 5 * 0.15));
    const sz = r * (1 - p) * 0.35;
    drop(c, x, py, sz, 0.35 * Math.sin(i), i % 3 ? '#ffcd8eca' : '#b9fff5d1');
  }
  for (let k = Math.min(ribbon.pins.length - 1, Math.floor((tick + length) / span)); k > tick / span; k--) {
    const p = (k * span - tick) / length;
    const [x, py] = project(p, 0);
    const size = r * (1.03 - p * 0.85);
    dot(c, x, py, size, '#783657'); ring(c, x, py, size, sun, 1.7);
    spark(c, x, py, size * 0.87);
  }
  c.beginPath(); c.moveTo(focus - radius, y); c.lineTo(focus + radius, y); stroke(c, '#fff5d676', 1);
  const left = target - tolerance * radius, right = target + tolerance * radius;
  c.beginPath(); c.moveTo(left, y); c.lineTo(right, y);
  stroke(c, ink, 8); stroke(c, lit ? sea : rose, 4);
  for (const x of [left, right]) {
    c.beginPath(); c.moveTo(x, y - r * 0.53); c.lineTo(x, y + r * 0.53);
    stroke(c, cream, 2.8);
  }
  if (shield) ring(c, player, y, r * 2.7, sea, 2.5);
  glow(c, player, y, r * 4, lit ? '#fffac6c9' : '#ff7e5f8a');
  dot(c, player, y, r * 1.88, '#142741d6');
  ring(c, player, y, r * 1.65, '#ffe0b24c', 2);
  ring(c, player, y, r * 1.65, s.caught >= required ? sea : sun, r * 0.31,
    -TAU / 4, TAU * (Math.min(1, s.caught / required) - 0.25));
  dot(c, player, y, r, lit ? cream : rose);
  dot(c, player - r * 0.22, y - r * 0.22, r * 0.39, '#fff');
  if (round.glow) ring(c, player, y, (3.9 - round.glow / 12) * r, '#fffeaeaf', 1.7);
  c.restore();
}

export function paintDuet(c: Paint, w: number, h: number, round: Round, assist: boolean, motion: boolean, closing: number) {
  const s = round.stage;
  if (s.mode !== 'duet') return;
  const { slots, marks } = round.map.duet!;
  const finished = s.beat === marks.length;
  const [a, b, opposed] = marks[Math.min(marks.length - 1, s.beat)];
  const gap = Math.min(w * 0.86 / (slots - 1), h * 0.106);
  const r = Math.min(gap * 0.306, h * 0.028);
  const x = (cell: number) => w / 2 + gap * (cell - (slots - 1) / 2);
  const middle = h * (w > 680 ? 0.567 : 0.525);
  const join = finished ? motion ? clamp(closing / 25, 0, 1) : 1 : 0;
  const distance = Math.min(gap * 1.24, h * 0.084) * (1 - join);
  const slide = motion ? (finished ? Math.max(0, s.slide - closing) : s.slide) / 9 : 0;
  const gold = x(s.gold + (s.fromGold - s.gold) * slide ** 2);
  const jade = x(s.jade + (s.fromJade - s.jade) * slide ** 2);
  c.save();
  c.fillStyle = linear(c, 0, h, ['#34265155', '#6528601a', '#1d234dab', '#06304a91']);
  c.fillRect(0, 0, w, h);
  const arc = (a: number, b: number, bend: number) => {
    c.beginPath(); c.moveTo(a, middle - distance);
    c.bezierCurveTo(a + bend, middle, b - bend, middle, b, middle + distance);
  };
  for (let i = 0; i < slots; i++) {
    const j = opposed ? slots - 1 - i : i;
    arc(x(i), x(j), (j - i) * gap * 0.1);
    stroke(c, '#ffe6ab47', 1);
  }
  arc(gold, jade, (jade - gold) * 0.21);
  stroke(c, '#1d2843bc', 6); stroke(c, '#ffe6b4', 2);
  for (const side of [-1, 1]) {
    const y = middle + side * distance;
    const top = side < 0;
    const color = top ? sun : sea;
    const mark = top ? a : b;
    const source = top ? gold : jade;
    const fast = top !== s.swapped;
    const matched = (top ? s.gold : s.jade) === mark;
    const line = (offset: number, color: string, width: number) => {
      c.beginPath(); c.moveTo(x(0), y + offset); c.lineTo(x(slots - 1), y + offset);
      stroke(c, color, width);
    };
    line(0, '#13203ea6', r * 1.22); line(0, color, 1.4);
    line(-r * 0.49, '#fff6c884', 0.8); line(r * 0.49, '#fff6c884', 0.8);
    for (let i = 0; i < slots; i++) {
      dot(c, x(i), y, r * 0.51, ink);
      ring(c, x(i), y, r * 0.45, color, 1.45);
      dot(c, x(i), y, r * 0.112, cream);
    }
    if (assist && !finished) for (const dir of [-1, 1]) {
      const next = stride(slots, s.gold, s.jade, s.swapped, opposed, dir);
      ring(c, x(top ? next[0] : next[1]), y, r * 0.77, color, 1.8);
    }
    const px = x(mark);
    c.beginPath(); c.moveTo(px, y);
    c.lineTo(px, y + side * (2.1 + (fast ? 1.15 : 0.7)) * r); stroke(c, color, 1.3);
    for (let i = 0; i < (fast ? 2 : 1); i++)
      drop(c, px, y + side * (2.15 + i * 0.97) * r, r * 0.63, top ? Math.PI : 0, color);
    dot(c, px, y, r * 1.4, ink);
    ring(c, px, y, r * 1.34, color, matched ? 3.5 : 2.1);
    if (!matched && top) spark(c, px, y, 0.76 * r, color);
    if (!matched && !top) crescent(c, px, y, 0.6 * r, color, ink);
    glow(c, source, y, 3.4 * r, top ? '#ffe996ac' : '#61ffddad');
    dot(c, source, y, r * 1.01, ink);
    if (top) {
      dot(c, source, y, r * 0.89, color);
      spark(c, source, y, r * 0.88, ink);
    } else crescent(c, source, y, r * 0.89, color, ink);
    if (round.glow) ring(c, source, y, r * (2.77 - round.glow / 20), cream, 1.25);
  }
  if (join) {
    glow(c, gold, middle, join * gap * 2.6, '#ffefbbb4');
    spark(c, gold, middle, join * gap * 1.45);
  }
  c.restore();
}
