import { Paint, cream, dot, drop, fill, glow, ink, linear, paintValley, ring, rose, sea, spark, stroke, sun } from './art';
import { TAU, angle, clamp, core, dishAt, lane, random, rhythmBeat, rowTick, twist, type Round } from './levels';
import { paintRoom } from './room-art';
import { paintWheel } from './tidewheel-art';
import { paintDuet, paintLightSky, paintRibbon } from './lightline-art';
import { Journey, transitionTicks } from './journey';
import { balances } from './household';
import { spoolNeighbor, traceThread } from './loom';
import { albumLayout } from './album';
import { paintMirrors, paintScore, paintWeek } from './recording-art';
import { paintStreet, townPlate, tram, umbrella } from './town-art';

function pearl(c: Paint, x: number, y: number, radius: number, t: number, active = true) {
  c.save();
  c.translate(x, y);
  if (active) {
    glow(c, 0, 0, 4.7 * radius, '#ffd46d9c');
    ring(c, 0, 0, radius * (1.42 + Math.sin(t * 3) * 0.11), '#fff2aa9e', 1.3);
  }
  dot(c, 0, 0, radius, active ? '#fffbe3' : '#ffecc0');
  dot(c, radius * 0.2, radius * 0.22, radius * 0.53, active ? '#ffe393' : '#f39472');
  dot(c, -radius * 0.22, -radius * 0.28, 0.29 * radius, '#ffffff');
  c.restore();
}
function thorn(c: Paint, x: number, y: number, r: number, t: number) {
  c.save(); c.translate(x, y); c.rotate(t * 0.28);
  for (let i = 0; i < 9; i++) {
    c.rotate(TAU / 9);
    c.beginPath(); c.moveTo(-r * 0.36, -r * 0.42);
    c.quadraticCurveTo(-r * 0.08, -r * 0.72, r * 0.24, -r * (1.1 + (i % 3) * 0.15));
    c.quadraticCurveTo(r * 0.01, -r * 0.72, r * 0.38, -r * 0.35);
    fill(c, '#392542'); stroke(c, '#fa817e', 1.5);
  }
  dot(c, 0, 0, r * 0.67, '#392542');
  ring(c, 0, 0, r * 0.46, '#e44b66', r * 0.08);
  drop(c, 0, 0, 0.35 * r, 0, '#ff817d');
  c.restore();
}

function racer(c: Paint, x: number, y: number, size: number, t: number, active: boolean, drift = 0) {
  for (let i = 30; i > 0; i--) {
    const p = i / 30;
    c.beginPath();
    for (let j = i; j >= i - 1; j--) {
      const u = j / 30;
      c.lineTo(x + Math.sin(t * 6 - u * 9) * size * 0.97 * u + drift * u, y + size * 8.6 * u);
    }
    stroke(c, active ? cream : '#ffedca', Math.max(0.5, (1 - p) * size * 0.44));
  }
  pearl(c, x, y, size, t, active);
}

export function track(w: number, h: number, p: number, offset: number, t: number) {
  const scale = Math.min(w * 0.45, h * 0.51);
  const z = p ** 1.56;
  const wave = Math.sin(t * 0.27 + p * 5 - 2) * Math.sin(Math.PI * p) * scale * 0.18;
  return { x: w / 2 + wave + offset * scale * (0.05 + z * 0.78), y: h * (0.41 + z * 0.321) };
}
function run(c: Paint, w: number, h: number, t: number, r: Round, city: boolean) {
  const s = r.stage;
  if (s.mode !== 'current') return;
  const { rows, spacing } = r.map.course!;
  const k = Math.min(w, h);
  for (let i = -4; i <= 4; i++) {
    c.beginPath();
    for (let j = 0; j <= 70; j++) {
      const p = j * 0.022;
      const { x, y } = track(w, h, p, i * 0.19, t);
      c.lineTo(x + k * 0.009 * Math.sin(t * 0.5 + j * 0.28 + i), y);
    }
    stroke(c, i % 4 === 0 ? '#ffd6a785' : '#ffc7c52a', i % 4 === 0 ? 1.4 : 0.84);
  }
  const rng = random(335);
  for (let i = 0; i < 80; i++) {
    const p = (rng() + 0.19 * t) % 1.46;
    const offset = (rng() * 2 - 1) * 1.3;
    const { x, y } = track(w, h, p, offset, t);
    const end = track(w, h, p + 0.009 + rng() * 0.017, offset, t);
    c.beginPath(); c.moveTo(x, y); c.lineTo(end.x, end.y); stroke(c, '#f7d8c85e', 0.5 + p);
  }
  for (let i = 0; i < 13; i++) {
    const p = 0.24 + (rng() * 1.13 + t * (rng() * 0.06 + 0.012)) % 1.13;
    const offset = (i % 2 ? -1 : 1) * (0.27 + rng() * 0.76 + Math.sin(t * 0.6 + i) * 0.1);
    const { x, y } = track(w, h, p, offset, t);
    c.globalAlpha = 0.43 + rng() * 0.37;
    if (city) umbrella(c, x, y, k * (0.006 + 0.017 * p), i % 2 ? '#6eafb4' : '#efa460');
    else racer(c, x, y, k * (0.002 + 0.009 * p), t + i, false, offset * k * p * 0.049);
  }
  c.globalAlpha = 1;
  for (let i = Math.min(rows.length - 1, s.row + 8); i >= Math.max(0, s.row - 2); i--) {
    const remaining = rowTick(i, spacing) - r.tick;
    const p = 1 - remaining / 480;
    if (p <= 0.04 || p > 1.47) continue;
    const gate = rows[i], size = (0.006 + 0.046 * p * p) * k;
    c.globalAlpha = clamp((p - 0.04) * 4, 0, 1) * clamp((1.33 - p) * 5, 0, 1);
    for (const col of gate.blocked) {
      const { x, y } = track(w, h, p, lane(col), t);
      c.beginPath(); c.ellipse(x, y + size * 0.5, size * 1.19, size * 0.4, 0, 0, TAU);
      fill(c, '#391d4966');
      if (city) tram(c, x, y, size);
      else thorn(c, x, y, size, t + i);
    }
    if (gate.star && remaining > 0) {
      const { x, y } = track(w, h, p, lane(gate.gap), t);
      glow(c, x, y, size * 2.2, '#fff399ae');
      spark(c, x, y, size * 0.86, '#fffce1');
      ring(c, x, y, size * 0.71, '#fff4bdab');
    }
  }
  c.globalAlpha = 1;
  const player = track(w, h, 1, s.x, t), radius = Math.max(10, k * 0.021);
  if (r.shield) ring(c, player.x, player.y, radius * 2.6, sea, 3);
  if (city) {
    glow(c, player.x, player.y, radius * 3.5, '#ffcc739c');
    umbrella(c, player.x, player.y, radius * 1.9, '#ff574b');
  } else racer(c, player.x, player.y, radius, t, true, k * s.x * 0.083);
  if (r.glow) ring(c, player.x, player.y, radius * (4 - r.glow / 10), '#ffefac87', 1 + r.glow / 12);
}

function runUndertow(c: Paint, w: number, h: number, t: number, r: Round) {
  const s = r.stage;
  if (s.mode !== 'undertow') return;
  const { rows, spacing } = r.map.course!;
  const k = Math.min(w, h);
  const phaseColors = ['#ffd58b', '#80e5df'];
  for (let phase = 0; phase < 2; phase++) {
    c.globalAlpha = phase === s.phase ? 0.85 : 0.25;
    c.beginPath();
    for (let j = 0; j <= 70; j++) {
      const p = j * 0.022;
      const { x, y } = track(w, h, p, phase ? 0.17 : -0.17, t);
      c.lineTo(x, y);
    }
    stroke(c, phaseColors[phase], phase === s.phase ? 2.4 : 1.1);
  }
  c.globalAlpha = 1;
  const rng = random(811);
  for (let i = 0; i < 42; i++) {
    const p = (rng() + t * (0.01 + rng() * 0.025)) % 1.4;
    const { x, y } = track(w, h, p, (i % 2 ? 1 : -1) * (0.08 + rng() * 0.34), t);
    spark(c, x, y, k * (0.001 + rng() * 0.003), '#fff0c978');
  }
  for (let i = Math.min(rows.length - 1, s.row + 7); i >= s.row; i--) {
    const remaining = rowTick(i, spacing) - r.tick;
    const p = 1 - remaining / 480;
    if (p <= 0.04 || p > 1.47) continue;
    const gate = rows[i], offset = gate.phase ? 0.17 : -0.17;
    const { x, y } = track(w, h, p, offset, t);
    const size = (0.008 + 0.039 * p * p) * k;
    const active = gate.phase === s.phase;
    c.globalAlpha = clamp((p - 0.04) * 4, 0, 1) * clamp((1.33 - p) * 5, 0, 1);
    c.beginPath(); c.ellipse(x, y + size * 0.5, size * 1.2, size * 0.39, 0, 0, TAU);
    fill(c, '#251e4966');
    c.beginPath(); c.ellipse(x, y, size, size * 0.56, 0, 0.11, TAU - 0.11);
    stroke(c, active ? phaseColors[gate.phase] : '#f47f8b', size * 0.12);
    ring(c, x, y, size * 0.58, '#fff0c9ad', Math.max(1, size * 0.035));
    dot(c, x + (gate.phase ? 1 : -1) * size * 1.15, y, size * 0.14, phaseColors[gate.phase]);
    if (gate.star && remaining > 0) {
      glow(c, x, y, size * 2.1, '#fff09b94');
      spark(c, x, y, size * 0.48, '#fffce2');
    }
  }
  c.globalAlpha = 1;
  const player = track(w, h, 1, s.phase ? 0.17 : -0.17, t);
  const radius = Math.max(10, k * 0.022);
  if (r.shield) ring(c, player.x, player.y, radius * 2.6, phaseColors[s.phase], 3);
  glow(c, player.x, player.y, radius * 3, `${phaseColors[s.phase]}99`);
  ring(c, player.x, player.y, radius * 1.65, phaseColors[s.phase], 2.2);
  pearl(c, player.x, player.y, radius, t);
  if (r.glow) ring(c, player.x, player.y, radius * (4 - r.glow / 10), '#ffefac87', 1 + r.glow / 12);
}

export function boardBox(w: number, h: number) {
  const portrait = w <= 680 && h > 600;
  const size = Math.min(w * 0.87, portrait ? h - 328 : h * 0.669);
  const y = portrait ? Math.min(h * 0.51, h - 190 - size / 2) : h * 0.51;
  return { x: w / 2, y, size, left: (w - size) / 2, top: y - size / 2 };
}
function board(c: Paint, size: number, r: Round, t: number, assist: boolean) {
  const l = r.map, s = r.stage, n = l.width, cell = size / n, d = size / 2;
  const x = (i: number) => (i % n + 0.5) * cell - d;
  const y = (i: number) => (Math.floor(i / n) + 0.5) * cell - d;
  if (s.mode === 'carry') return paintRoom(c, size, l.room!, s);
  if (s.mode === 'unwind') return paintWheel(c, size, l.wheel!, s, r.hurt, r.glow);
  if (s.mode === 'street') return paintStreet(c, size, l.houses!, s);
  if (s.mode === 'calendar') return paintWeek(c, size, l.week!, s, assist);
  if (s.mode === 'score') return paintScore(c, size, l.sheet!, s, assist);
  if (s.mode === 'mirror') return paintMirrors(c, size, l.pair!, s, assist);
  if (s.mode === 'album') {
    const { stops, sequence } = l.memory!;
    const { tiles, weather, undo } = albumLayout(stops.length);
    c.save(); c.translate(-d, -d); c.scale(size / 1000, size / 1000);
    c.beginPath(); c.roundRect(0, 12, 1000, 976, 16);
    fill(c, linear(c, 0, 1000, ['#303355eb', '#19445aee'])); stroke(c, sun, 3);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const label = (text: string, px: number, py: number, font: number, color: string) => {
      c.font = `${font}px "Microsoft YaHei",system-ui,sans-serif`; c.fillStyle = color;
      c.fillText(text, px, py, 266);
    };
    const stamp = (px: number, py: number, rain: number) => {
      if (rain) drop(c, px, py, 42, Math.PI, sea);
      else { dot(c, px, py, 26, sun); ring(c, px, py, 37, sun, 3); }
    };
    stamp(weather.x * 1000, weather.y * 1000, s.weather);
    ring(c, 500, 133, 63, cream, 2);
    label('撤回', undo.x * 1000, undo.y * 1000, 38, s.chosen.length ? cream : '#8497a1');
    label(`${s.chosen.length} / ${stops.length}`, 121, 133, 39, cream);
    c.beginPath(); s.chosen.forEach(i => c.lineTo(tiles[i].x * 1000, tiles[i].y * 1000));
    stroke(c, rose, 9);
    tiles.forEach((tile, i) => {
      const x = tile.x * 1000, y = tile.y * 1000, order = s.chosen.indexOf(i);
      c.beginPath(); c.roundRect(x - 139, y - 86, 278, 172, 8);
      fill(c, order >= 0 ? '#23536a' : s.focus === i ? '#ffcd92' : '#ffe7bd');
      stroke(c, s.focus === i ? sea : '#feb680', s.focus === i ? 9 : 2);
      label(stops[sequence[i]][0], x, y + 36, 39, order < 0 ? ink : cream);
      if (order >= 0) stamp(x, y - 37, (s.rain >> order) & 1);
      else spark(c, x, y - 37, 31, '#bc614f');
    });
    label('下一处', 152, 259, 34, cream);
    const next = s.chosen.length;
    if (next < stops.length) {
      label(assist ? stops[next][0] : `第 ${next + 1} 站`, 500, 259, 40, cream);
      stamp(853, 259, (s.rain >> next) & 1);
    }
    c.restore();
    return;
  }
  if (s.mode === 'loom') {
    const { origin, fixed } = l.loom!;
    const { lit } = traceThread(s.spools, n, origin);
    c.beginPath(); c.roundRect(-d, -d, size, size, 8);
    fill(c, linear(c, -d, d, ['#3c3149', '#252941', '#1b4046'])); stroke(c, '#f7d39f', 2);
    for (let i = 0; i < s.spools.length; i++) {
      const active = lit.has(i), pinned = fixed.includes(i);
      c.save(); c.translate(x(i), y(i)); c.scale(cell, cell);
      dot(c, 0, 0, 0.43, active ? '#722d47' : '#223047');
      ring(c, 0, 0, 0.414, pinned ? sun : '#b6938488', pinned ? 0.021 : 0.01);
      for (let edge = 0; edge < 4; edge++) {
        if (s.spools[i] & (1 << edge)) {
          const next = spoolNeighbor(i, edge, n);
          const joined = !!(s.spools[next] & (1 << (edge ^ 2)));
          const end = joined ? 0.5 : 0.387;
          c.beginPath(); c.moveTo(0, 0); c.lineTo(end, 0);
          stroke(c, '#161b30', 0.14); stroke(c, active ? '#ff615d' : '#739499', 0.098);
          stroke(c, active ? '#ffdfa3' : '#b1c8bb', 0.022);
          if (!joined) dot(c, end, 0, 0.065, assist ? rose : active ? sun : '#94ada7');
        }
        c.rotate(Math.PI / 2);
      }
      dot(c, 0, 0, 0.154, ink);
      dot(c, 0, 0, 0.12, active ? sun : '#a5826e');
      if (pinned) {
        c.rotate(Math.PI / 4); c.fillStyle = ink; c.fillRect(-0.063, -0.063, 0.126, 0.126);
      } else dot(c, 0, 0, 0.047, ink);
      if (i === origin) { glow(c, 0, 0, 0.56, '#ff9429ce'); spark(c, 0, 0, 0.29); }
      if (s.at === i) ring(c, 0, 0, 0.47, sea, 0.025);
      c.restore();
    }
    return;
  }
  if (s.mode === 'ledger') {
    const book = l.book!, left = balances(book, s);
    const queue = book.slips.slice(s.allocations.length);
    const stuck = queue[0] > Math.max(...left);
    c.save(); c.scale(size, size);
    c.beginPath(); c.roundRect(-0.5, -0.38, 1, 0.74, 0.035);
    fill(c, linear(c, -0.38, 0.36, ['#203250ea', '#1a4256ed'])); stroke(c, '#ffdaab96', 0.004);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const text = (value: string, x: number, y: number, px: number, color: string) => {
      c.save(); c.translate(x, y); c.scale(0.001, 0.001);
      c.font = `500 ${px}px "Microsoft YaHei",system-ui,sans-serif`; c.fillStyle = color;
      c.fillText(value, 0, 0); c.restore();
    };
    const gap = Math.min(0.086, 0.86 / Math.max(1, queue.length));
    for (let i = 1; i < queue.length; i++) {
      const x = (i - queue.length / 2) * gap;
      dot(c, x, -0.292, gap * 0.42, '#ffffff16');
      text(String(queue[i]), x, -0.292, 38, cream);
    }
    if (queue.length) {
      ring(c, 0, -0.14, 0.082, stuck ? rose : sun, 0.005);
      dot(c, 0, -0.14, 0.069, stuck ? rose : sun);
      text(String(queue[0]), 0, -0.14, 71, ink);
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.moveTo(0, -0.058); c.lineTo((i - 1) * 0.311, 0.062);
        stroke(c, queue[0] <= left[i] ? sun : '#eedabb42', 0.003);
      }
    }
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.311;
      c.beginPath(); c.roundRect(x - 0.134, 0.047, 0.268, 0.229, 0.01);
      fill(c, !left[i] ? sea : s.focus === i ? '#ffca85' : '#fae6c5');
      if (i === s.focus) stroke(c, '#fffadc', 0.009);
      c.beginPath(); c.moveTo(x - 0.133, 0.05); c.lineTo(x, 0.13); c.lineTo(x + 0.133, 0.05);
      fill(c, '#843c4433'); stroke(c, '#73394477', 0.003);
      dot(c, x, 0.12, 0.02, '#b55251');
      text(book.names[i], x, 0.176, 40, ink);
      text(String(left[i]), x, 0.233, 54, ink);
    }
    text(stuck ? '这一束放不下了' : '还差', 0, 0.318, 34, stuck ? rose : cream);
    c.restore();
    return;
  }
  if (s.mode === 'maze' || s.mode === 'weave') {
    const maze = s.mode === 'maze';
    const bg = linear(c, -d, d, ['#30315aef', '#192d4aee', '#143850fa']);
    c.beginPath(); c.roundRect(-d - 4, -d - 4, size + 8, size + 8, 24);
    fill(c, bg); stroke(c, '#ffdaab96', 2);
    if (maze) {
      const { walls, target } = l.board!;
      for (let i = 0; i < walls.length; i++) {
        if (!walls[i]) continue;
        const px = x(i), py = y(i);
        c.beginPath(); c.moveTo(px, py);
        if (walls[i + n]) c.lineTo(px, py + cell);
        c.moveTo(px, py);
        if (i % n !== n - 1 && walls[i + 1]) c.lineTo(px + cell, py);
        stroke(c, '#c57989', cell * 0.49);
        stroke(c, '#f6ac90', cell * 0.26);
        dot(c, px, py, cell * 0.16, '#ffd599');
      }
      c.beginPath(); s.path.forEach(i => c.lineTo(x(i), y(i))); stroke(c, sea, cell * 0.105);
      for (const i of s.lights) spark(c, x(i), y(i), cell * 0.48, sun);
      ring(c, x(target), y(target), cell * 0.49, s.lights.length ? rose : sea, 2);
      dot(c, x(target), y(target), cell * 0.18, s.lights.length ? rose : cream);
      pearl(c, x(s.at), y(s.at), cell * 0.27, t);
    } else {
      for (let i = 0; i < n * n; i++) {
        const px = x(i), py = y(i);
        if (i % n < n - 1) {
          c.beginPath(); c.moveTo(px, py); c.lineTo(px + cell, py); stroke(c, '#95b7a56e', 1);
        }
        if (i + n < n * n) {
          c.beginPath(); c.moveTo(px, py); c.lineTo(px, py + cell); stroke(c, '#95b7a56e', 1);
        }
        const lit = s.bits & (1 << i);
        if (lit) glow(c, px, py, cell * 0.54, '#ffd87a8e');
        for (let j = 0; j < 4; j++) {
          const a = TAU * j / 4;
          drop(c, px + Math.sin(a) * cell * 0.17, py - Math.cos(a) * cell * 0.17, cell * 0.147, a, lit ? sun : '#587284');
        }
        dot(c, px, py, cell * 0.064, lit ? cream : '#97c7bc');
        if (s.at === i) ring(c, px, py, cell * 0.4, sea, 2);
      }
    }
    return;
  }
  if (s.mode === 'breath') {
    const beat = rhythmBeat(l, r.tick);
    const bell = d * 0.48;
    c.save();
    c.translate(0, d * 0.02);
    ring(c, 0, 0, bell, '#ffd8ad80', 1.5);
    ring(c, 0, 0, bell * (0.66 + beat.phase * 0.28), '#fff0c9b5', 2.5);
    for (let i = 0; i < 8; i++) {
      const a = TAU * i / 8 + t * 0.08;
      const px = Math.cos(a) * bell * 0.74, py = Math.sin(a) * bell * 0.74;
      drop(c, px, py, d * 0.065, a, i % 2 ? '#f4897b99' : '#f9c998aa');
    }
    ring(c, 0, bell * 0.42, d * 0.075, beat.phase > beat.beat.phase - l.rhythm.tolerance &&
      beat.phase < beat.beat.phase + l.rhythm.tolerance ? sea : sun, 3);
    pearl(c, 0, 0, d * 0.105, t);
    c.restore();
    return;
  }
  dot(c, 0, 0, d, linear(c, -d, d, ['#422c5ac7', '#182e50e8', '#145365ea']));
  ring(c, 0, 0, d, '#ffd8ad99', 1.5);
  ring(c, 0, 0, d + 6, '#ffd8ad75');
  if (s.mode === 'shoal') {
    for (const mote of s.cells) {
      const px = mote.x * d, py = mote.y * d, radius = mote.size * d;
      if (mote.size > s.size) thorn(c, px, py, radius, t);
      else {
        ring(c, px, py, radius, '#ffdf9a94');
        drop(c, px, py, radius * 0.88, Math.atan2(mote.vy, mote.vx), sun);
      }
    }
    const open = s.eaten >= l.quota;
    const egg = core(r.tick), px = egg.x * d, py = egg.y * d;
    ring(c, px, py, d * 0.15, open ? cream : '#e1cdd751', 2);
    if (open) { glow(c, px, py, d * 0.3, '#ffe498b3'); spark(c, px, py, d * 0.14); }
    else ring(c, px, py, d * 0.15, sun, 3, -Math.PI / 2, -Math.PI / 2 + TAU * s.eaten / l.quota);
    pearl(c, s.x * d, s.y * d, s.size * d, t);
    if (r.shield) ring(c, s.x * d, s.y * d, s.size * d * 1.4, sea, 2);
  } else if (s.mode === 'knot') {
    const a = twist(l, s);
    const aligned = Math.abs(a) < 0.275;
    c.save(); c.rotate(s.turn);
    for (let j = 0; j < 16; j++) {
      c.rotate(TAU / 16);
      drop(c, 0, -d * 0.66, d * 0.26, 0, '#62959b33');
    }
    c.restore();
    let b = a;
    for (let i = s.rings; i < l.turns.length; i++) {
      if (i > s.rings) b = angle(b + l.turns[i]);
      const radius = d * (0.87 - 0.51 * i / l.turns.length);
      const start = b - Math.PI / 2;
      const front = i === s.rings;
      const color = front ? (aligned ? sea : sun) : '#cc6b79';
      ring(c, 0, 0, radius, color, front ? d * 0.041 : d * 0.025, start + 0.29, start + TAU - 0.29);
      for (const dir of [-1, 1]) {
        dot(c, Math.sin(b + dir * 0.29) * radius, -Math.cos(b + dir * 0.29) * radius, d * 0.029, color);
      }
    }
    drop(c, 0, -d * 0.97, d * 0.102, 0, cream);
    c.beginPath(); c.moveTo(0, -d); c.lineTo(0, 0); stroke(c, '#fffac965', 2);
    pearl(c, 0, 0, d * 0.103, t);
    ring(c, 0, 0, d * 0.23, sea, 4, -Math.PI / 2, TAU * s.tension - Math.PI / 2);
  } else if (s.mode === 'table') {
    const drawDish = (type: number, x: number, y: number) => {
      if (!type) dot(c, x, y, d * 0.082, cream);
      else if (type === 1) spark(c, x, y, d * 0.149, sun);
      else drop(c, x, y, d * 0.12, 0.6, sea);
    };
    ring(c, 0, -d * 0.79, d * 0.17, sun, 2);
    drawDish(l.dishes[s.meals], 0, -d * 0.79);
    for (let i = s.row; i <= s.row + 2; i++) {
      const p = (rowTick(i, l.interval) - r.tick) / 202;
      if (p < 0 || p > 1) continue;
      for (let j = 0; j < 3; j++) drawDish(dishAt(l.seed, i, j), lane(j) * d * 0.83, d * (0.59 - p * 1.1));
    }
    const px = s.x * d * 0.83;
    c.beginPath(); c.arc(px, d * 0.59, d * 0.19, 0, Math.PI); fill(c, '#fff1be');
    ring(c, px, d * 0.59, d * 0.15, rose, 3, 0.3, Math.PI - 0.3);
  }
}

export class Ocean {
  private cache = document.createElement('canvas');
  private key = '';
  private c: Paint;
  constructor(private canvas: HTMLCanvasElement) { this.c = canvas.getContext('2d')!; }
  draw(game: Journey, t: number, transparent = false) {
    const { canvas, c, cache } = this;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2450000 / (w * h)));
    const { round, page } = game;
    const city = page.chapter >= 6;
    const sky = page.chapter === 0 ? page.mode : undefined;
    const key = `${w}/${h}/${ratio}/${page.chapter}/${sky}`;
    if (transparent) {
      this.key = '';
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.lineCap = c.lineJoin = 'round';
    } else if (this.key !== key) {
      this.key = key;
      canvas.width = cache.width = Math.round(w * ratio);
      canvas.height = cache.height = Math.round(h * ratio);
      const painter = cache.getContext('2d')!;
      painter.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (city) townPlate(painter, w, h, page.chapter, 734 + page.chapter * 23);
      else paintValley(painter, w, h, 734 + page.chapter * 23, sky !== 'ribbon' && sky !== 'duet');
      if (sky === 'undertow' || sky === 'ribbon' || sky === 'duet') paintLightSky(painter, w, h, sky);
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.lineCap = c.lineJoin = 'round';
    }
    if (transparent) c.clearRect(0, 0, w, h);
    else {
      c.drawImage(cache, 0, 0, w, h);
      const mood = ['#00000000', '#073f6870', '#53296260', '#b5386655', '#16476370', '#ffec9c2a'][page.chapter]
        ?? '#00000000';
      c.fillStyle = mood; c.fillRect(0, 0, w, h);
    }
    if (page.mode === 'current') run(c, w, h, t, round, city);
    else if (page.mode === 'undertow') runUndertow(c, w, h, t, round);
    else if (page.mode === 'ribbon') paintRibbon(c, w, h, round);
    else if (page.mode === 'duet') paintDuet(c, w, h, round, game.settings.assist,
      !game.settings.reduceMotion, game.transition ? transitionTicks - game.transition : 0);
    else {
      const { x, y, size } = boardBox(w, h);
      if (!transparent) { c.fillStyle = '#09193a58'; c.fillRect(0, 0, w, h); }
      c.save(); c.translate(x, y); board(c, size, round, t, game.settings.assist); c.restore();
    }
    if (round.hurt) {
      c.globalAlpha = Math.min(round.hurt / 40, 1) * 0.28;
      c.fillStyle = '#f33750'; c.fillRect(0, 0, w, h); c.globalAlpha = 1;
    }
  }
}
