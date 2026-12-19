import { cream, dot, fill, glow, ink, linear, ring, rose, sea, spark, stroke, sun, type Paint } from './art';
import { unbound, type Unwind, type Wheel } from './tidewheel';

const circle = 2 * Math.PI;
const down = Math.PI / 2;

function tideGlass(c: Paint, spin: number) {
  c.save();
  c.beginPath(); c.arc(0, 0, 0.205, 0, circle); c.clip();
  c.fillStyle = linear(c, -0.2, 0.1, ['#904e78', '#fe8e73', '#ffdea4']);
  c.fillRect(-0.21, -0.21, 0.42, 0.42);
  dot(c, -0.033, -0.044, 0.087, cream);
  ring(c, -0.033, -0.044, 0.104, '#fff8ce91', 0.004);
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    const y = 0.014 + i * 0.039;
    c.moveTo(-0.22, 0.21);
    for (let j = -24; j <= 24; j++) c.lineTo(j / 100, y + 0.019 * Math.sin(j * 0.21 + i * 2 + spin));
    c.lineTo(0.22, 0.21);
    fill(c, ['#bf6574', '#7f4771', '#42365e', '#192f50'][i]);
  }
  c.beginPath(); c.moveTo(-0.085, 0); c.lineTo(0.073, 0);
  c.lineTo(0.04, 0.03); c.lineTo(-0.049, 0.03); fill(c, '#472744');
  c.beginPath(); c.moveTo(-0.008, -0.101); c.lineTo(-0.008, -0.007);
  c.lineTo(-0.067, -0.007); fill(c, '#d54e58');
  c.beginPath(); c.moveTo(0.003, -0.072); c.lineTo(0.003, -0.007);
  c.lineTo(0.057, -0.007); fill(c, cream);
  c.restore();
  ring(c, 0, 0, 0.209, sun, 0.009);
  ring(c, 0, 0, 0.231, '#b76b77', 0.004);
}

export function paintWheel(c: Paint, size: number, wheel: Wheel, s: Unwind, hurt: number, glowTicks: number) {
  const { gaps, sectors, across, arcs, step, exit, knots } = wheel;
  const band = Math.floor(s.cell / sectors);
  const spin = (s.cell % sectors + s.offset) * step;
  const spacing = 0.54 / (gaps.length - 1);
  const radius = (row: number) => 0.308 + row * spacing;
  const ready = unbound(wheel, s);
  c.save(); c.scale(size / 2, size / 2);
  c.lineCap = c.lineJoin = 'round';
  dot(c, 0, 0, 1, linear(c, -1, 1, ['#462950', '#223259', '#143952', '#227574']));
  ring(c, 0, 0, 1, '#f7cc95', 0.012);
  ring(c, 0, 0, 0.974, '#ffd698a8', 0.004);
  c.save(); c.rotate(spin);
  for (let j = 0; j < sectors * 5; j++) {
    c.rotate(step / 5);
    const major = j % 5 === 4;
    c.beginPath(); c.moveTo(0, 0.967); c.lineTo(0, major ? 0.913 : 0.946);
    stroke(c, major ? sun : '#ffd9b487', major ? 0.008 : 0.004);
  }
  for (let row = 0; row < gaps.length; row++) {
    const r = radius(row);
    const lit = band === row;
    ring(c, 0, 0, r, '#15254377', spacing * 0.43);
    for (let j = 0; j < sectors; j++) {
      const slot = row * sectors + j;
      const a = down - step * j;
      if (arcs[slot]) {
        ring(c, 0, 0, r, lit ? '#bc6b4d' : '#655477', 0.038, a - step, a);
        ring(c, 0, 0, r - 0.005, lit ? sun : '#e9968b', 0.019, a - step, a);
      } else {
        for (const end of [a, a - step]) {
          c.save(); c.rotate(end - down);
          c.beginPath(); c.moveTo(0, r - 0.033); c.lineTo(0, r + 0.033);
          stroke(c, '#ff9785', 0.017); c.restore();
        }
      }
    }
  }
  for (let i = 0; i < across.length; i++) {
    const r = radius(Math.floor(i / sectors));
    c.save(); c.rotate(-(i % sectors) * step);
    if (across[i] > i) {
      const active = i === s.cell || across[i] === s.cell;
      const color = active ? cream : sea;
      for (const side of [-1, 1]) {
        c.beginPath(); c.moveTo(side * 0.024, r); c.lineTo(side * 0.024, r + spacing);
        stroke(c, color, active ? 0.017 : 0.01);
      }
      for (let j = 1; j < 5; j++) {
        const y = r + spacing * j / 5;
        c.beginPath(); c.moveTo(-0.023, y); c.lineTo(0.023, y);
        stroke(c, color, 0.008);
      }
    }
    if (across[i] >= 0) {
      dot(c, 0, r, 0.032, ink); ring(c, 0, r, 0.029, sea, 0.012);
    } else dot(c, 0, r, 0.013, cream);
    const knot = knots.indexOf(i);
    if (knot >= 0 && !(s.lit & 1 << knot)) {
      glow(c, 0, r, 0.105, '#ff985acc');
      dot(c, 0, r, 0.062, '#ad384d'); ring(c, 0, r, 0.06, sun, 0.009);
      spark(c, 0, r, 0.055, cream);
    } else if (knot >= 0) ring(c, 0, r, 0.038, '#fec49d8a', 0.007);
    if (i === exit) {
      c.beginPath(); c.moveTo(-0.06, r); c.arc(0, r + 0.122, 0.06, Math.PI, 0);
      c.lineTo(0.06, r); stroke(c, ready ? cream : rose, 0.019);
      if (ready) spark(c, 0, r + 0.092, 0.061);
      else for (const x of [-0.028, 0, 0.028]) {
        c.beginPath(); c.moveTo(x, r + 0.018); c.lineTo(x, r + 0.134); stroke(c, rose, 0.009);
      }
    }
    c.restore();
  }
  c.restore();
  tideGlass(c, spin);
  const y = radius(band) - spacing * s.hop / 10;
  glow(c, 0, y, 0.133, '#fff0a5da');
  if (glowTicks) ring(c, 0, y, 0.07 + (26 - glowTicks) * 0.003, '#ffefac87', 0.009);
  dot(c, 0, y, 0.059, ink);
  dot(c, 0, y, 0.049, hurt ? rose : cream);
  dot(c, 0.009, y + 0.009, 0.028, sun);
  dot(c, -0.013, y - 0.019, 0.016, '#fff');
  c.beginPath(); c.moveTo(-0.046, 1.047); c.lineTo(0, 0.984); c.lineTo(0.046, 1.047);
  fill(c, across[s.cell] >= 0 ? sea : cream);
  c.restore();
}
