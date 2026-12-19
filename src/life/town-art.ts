import { cream, dot, drop, fill, ink, linear, ring, rose, sea, spark, stroke, sun, type Paint } from './art';
import { random, TAU } from './levels';
import type { Page } from './story';
import type { Stage } from './levels';

export function addresses(count: number) {
  const cols = count > 4 ? 3 : 2;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols), width = Math.min(cols, count - row * cols);
    return { x: 0.5 + (i % cols - (width - 1) / 2) * (cols === 2 ? 0.43 : 0.34),
      y: count === 2 ? 0.5 : 0.265 + row * 0.461 };
  });
}

export function paintStreet(c: Paint, size: number, houses: NonNullable<Page['houses']>, s: Extract<Stage, { mode: 'street' }>) {
  c.save();
  c.translate(-size / 2, -size / 2); c.scale(size / 1000, size / 1000);
  const lots = addresses(houses.length);
  c.beginPath();
  lots.forEach(({ x, y }) => c.lineTo(1000 * x, y * 1000 + 26));
  stroke(c, '#36233e', 10); stroke(c, '#fb866d', 5);
  for (const i of s.done) {
    const { x, y } = lots[i];
    c.beginPath(); c.moveTo(x * 1000, y * 1000);
    c.quadraticCurveTo(x * 1000 - 62, y * 1000 - 300, 500, -600);
    stroke(c, '#ffdb8a89', 3);
  }
  lots.forEach(({ x, y }, i) => {
    const selected = i === s.at, lit = s.done.includes(i), roof = [rose, '#56bdb5', '#e7a065', '#f48675', '#45b1aa', '#f4b35d'][i];
    c.save(); c.translate(x * 1000, y * 1000);
    if (selected) {
      c.beginPath(); c.ellipse(0, 45, 151, 42, 0, 0, TAU); stroke(c, sun, 6);
      spark(c, 0, -193, 24, cream);
    }
    c.beginPath(); c.moveTo(-136, 32); c.lineTo(-46, 111); c.lineTo(50, 123); c.lineTo(136, 32);
    fill(c, '#293755'); stroke(c, '#26304b', 3);
    c.beginPath(); c.ellipse(0, 32, 136, 28, 0, 0, TAU); fill(c, lit ? '#83d6ac' : '#447884');
    for (const sign of [-1, 1]) {
      c.fillStyle = ink; c.fillRect(sign * 109 - 4, -14, 8, 51);
      for (const v of [-25, -4, 8]) dot(c, sign * 109 + v / 3, v, 22, sign === 1 ? '#e28368' : '#458d81');
    }
    c.fillStyle = lit ? '#ffe5a3' : '#ddd0aa'; c.fillRect(-89, -76, 178, 111);
    c.fillStyle = '#763f59'; c.fillRect(41, -138, 23, 58);
    if (i % 3 !== 1) {
      c.beginPath(); c.moveTo(-111, -64); c.lineTo(-61, -143); c.lineTo(60, -143); c.lineTo(111, -64);
      fill(c, roof); stroke(c, '#493552', 4);
      for (let j = -3; j <= 3; j++) {
        c.beginPath(); c.moveTo(j * 16, -142); c.lineTo(j * 31, -65); stroke(c, '#ffe5b585', 3);
      }
    } else {
      c.fillStyle = roof; c.fillRect(-98, -135, 196, 66);
      clock(c, 0, -111, 44, i * 2 + 1);
    }
    for (const sign of [-1, 1]) {
      c.fillStyle = ink; c.fillRect(sign * 56 - 20, -41, 40, 46);
      c.fillStyle = lit ? '#ffdf7b' : '#536980'; c.fillRect(sign * 56 - 16, -37, 32, 38);
      c.fillStyle = ink; c.fillRect(sign * 56 - 2, -41, 4, 46);
    }
    c.beginPath(); c.roundRect(-23, -44, 46, 80, [22, 22, 0, 0]); fill(c, lit ? '#fcab57' : ink);
    if (lit) spark(c, 0, -6, 22);
    if (selected) umbrella(c, -31, 15, 45, '#fb4a44');
    c.beginPath(); c.roundRect(-149, 104, 298, 67, 7); fill(c, selected ? sun : '#182b40');
    stroke(c, lit ? sea : '#ffe6b684', 2);
    c.fillStyle = selected ? ink : lit ? sea : cream;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '500 41px "Microsoft YaHei",system-ui,sans-serif';
    c.fillText(houses[i].name, 0, 138, 268);
    c.restore();
  });
  c.restore();
}

export function umbrella(c: Paint, x: number, y: number, r: number, tint = rose) {
  c.save(); c.translate(x, y); c.scale(r, r);
  c.beginPath(); c.moveTo(0, -1.01); c.lineTo(0, 0.75);
  c.arc(-0.155, 0.75, 0.155, 0, Math.PI);
  stroke(c, '#482e44', 0.079); stroke(c, '#ffe5a5', 0.036);
  for (let i = -2; i < 2; i++) {
    const a = i / 2, b = (i + 1) / 2;
    c.beginPath(); c.moveTo(0, -0.87);
    c.quadraticCurveTo(a * 0.91, -0.77, a, 0.08);
    c.quadraticCurveTo(a + 0.25, -0.19, b, 0.08);
    c.quadraticCurveTo(b * 0.91, -0.77, 0, -0.87);
    fill(c, tint); stroke(c, '#ffdf9b', 0.018);
    if (i === 0 || i === 1) fill(c, i ? '#6f244990' : '#ab25487a');
    if (i === -1) fill(c, '#ffdfab40');
  }
  dot(c, 0, -0.91, 0.067, sun); c.restore();
}

export function tram(c: Paint, x: number, y: number, r: number, tint = '#c44a50') {
  c.save(); c.translate(x, y); c.scale(r, r);
  c.beginPath(); c.moveTo(0, -1.12); c.lineTo(-0.42, -1.35); c.lineTo(0.3, -1.66); c.lineTo(0.68, -1.48);
  c.lineTo(0, -1.12); stroke(c, '#392f49', 0.052);
  c.beginPath(); c.roundRect(-0.87, -1.14, 1.74, 1.8, 0.27);
  fill(c, tint); stroke(c, ink, 0.07);
  c.fillStyle = '#ffe6a4'; c.fillRect(-0.85, -0.08, 1.7, 0.175);
  c.fillStyle = ink; c.fillRect(-0.72, 0.55, 1.44, 0.17);
  for (const sign of [-1, 1]) {
    c.beginPath(); c.roundRect(sign * 0.367 - 0.321, -0.86, 0.642, 0.638, 0.065);
    fill(c, '#344459'); stroke(c, '#ffdb9c', 0.039);
    c.beginPath(); c.moveTo(sign * 0.367 - 0.08, -0.32); c.lineTo(sign * 0.367 + 0.17, -0.73);
    stroke(c, '#9adbd3a8', 0.066);
    dot(c, sign * 0.55, 0.286, 0.135, cream);
  }
  c.restore();
}

function clock(c: Paint, x: number, y: number, radius: number, hour: number) {
  c.save(); c.translate(x, y); c.scale(radius, radius);
  dot(c, 0, 0, 1, '#38475a');
  dot(c, 0, 0, 0.89, '#ffde9d');
  ring(c, 0, 0, 0.77, '#a16360', 0.015);
  for (let i = 0; i < 12; i++) {
    c.rotate(TAU / 12);
    c.fillStyle = '#774457';
    c.fillRect(-0.02, -0.8, 0.04, i % 3 ? 0.1 : 0.19);
  }
  c.beginPath(); c.moveTo(0, -0.72); c.lineTo(0, 0);
  c.rotate(hour * TAU / 12); c.lineTo(0, -0.53); stroke(c, '#513351', 0.072);
  dot(c, 0, 0, 0.07, rose); c.restore();
}

// The same street returns over a lifetime. The clock, railway and weather stay
// on the cached plate while the playable foreground can move independently.
export function townPlate(c: Paint, w: number, h: number, chapter: number, seed: number) {
  const rng = random(seed), unit = Math.min(w, h), line = 0.41 * h;
  const school = chapter >= 8 && chapter <= 11;
  const night = [10, 13, 16, 18].includes(chapter);
  const late = chapter > 17;
  const sky = night ? ['#232440', '#3e5978', '#94aca6', '#ffaf88'] :
    late ? ['#445579', '#878eb1', '#ffba98', '#ffd58b'] :
      school ? ['#22516e', '#5fb6bd', '#ffe9ab', '#ffb279'] : ['#483460', '#ce647e', '#ffaf79', '#ffe19a'];
  c.fillStyle = linear(c, 0, line, sky); c.fillRect(0, 0, w, h);
  const sx = w * 0.57, sy = line * 0.62;
  dot(c, sx, sy, unit * 0.137, night ? '#dbf6db' : '#fff1bc');
  for (let i = 1; i < 6; i++) ring(c, sx, sy, unit * (0.14 + i * 0.032), '#fff5c655', 0.82);
  for (let i = 0; i < 120; i++) {
    const x = rng() * w, y = rng() * line;
    c.beginPath(); c.ellipse(x, y, rng() * unit * 0.18, rng() * 0.009 * unit, -0.09, 0, TAU); fill(c, '#fff3c918');
    if (!(i % 4)) spark(c, x, y, 0.006 * unit * rng());
  }
  const far = night ? ['#75607c', '#58486a', '#303a56'] : ['#d7767f', '#a05373', '#584367'];
  for (let row = 0; row < 3; row++) {
    const color = far[row], base = line + row * unit * 0.05;
    for (let x = -0.04 * unit; x < w;) {
      const side = Math.abs(2 * x / w - 1);
      const bw = unit * (0.041 + rng() * 0.078);
      const bh = unit * (0.03 + side * (0.072 + rng() * 0.27));
      const y = base - bh;
      c.fillStyle = color; c.fillRect(x, y, bw, bh + unit * 0.12);
      c.fillStyle = '#321f483a'; c.fillRect(x, y, bw * 0.26, bh);
      c.fillStyle = '#ffd69c65'; c.fillRect(x, y, bw, 1.6);
      if (rng() < 0.47) {
        c.beginPath(); c.moveTo(x + bw / 2, y - bw * 0.4); c.lineTo(x + bw / 2, y); stroke(c, color, 1.6);
        dot(c, x + bw / 2, y - bw * 0.4, 1.63, sun);
      }
      for (let v = y + 0.012 * unit; v < base; v += 0.021 * unit) {
        for (let u = x + 0.35 * bw; u < x + bw * 0.9; u += unit * 0.016) {
          c.fillStyle = rng() < (night ? 0.6 : 0.28) ? '#ffe0a5aa' : '#221b422f';
          c.fillRect(u, v, 0.008 * unit, 0.011 * unit);
        }
      }
      x += bw * 0.96;
    }
  }
  const cx = w * 0.182, cy = line - unit * 0.19;
  c.fillStyle = '#49344f'; c.fillRect(cx - unit * 0.059, cy, unit * 0.118, unit * 0.31);
  c.fillStyle = '#80506b'; c.fillRect(cx - unit * 0.043, cy, unit * 0.016, unit * 0.31);
  clock(c, cx, cy, unit * 0.077, chapter % 12);
  // Suspended railway with a sequence of paper-lit windows.
  const rail = (x: number) => line + (x / w - 0.5) * unit * 0.085 - unit * 0.032;
  c.beginPath(); c.moveTo(0, rail(0)); c.lineTo(w, rail(w)); stroke(c, ink, unit * 0.019);
  c.beginPath(); c.moveTo(0, rail(0)); c.lineTo(w, rail(w)); stroke(c, '#f6c479', unit * 0.002);
  for (let i = 0; i < 3; i++) {
    const x = w * 0.71 - i * unit * 0.138;
    c.save(); c.translate(x, rail(x)); c.rotate(Math.atan(0.085 * unit / w));
    c.beginPath(); c.roundRect(0, -unit * 0.055, unit * 0.134, unit * 0.044, unit * 0.009);
    fill(c, i === 0 ? rose : '#9c4357'); stroke(c, '#fcd294', unit * 0.002);
    c.fillStyle = cream;
    for (let j = 0; j < 6; j++) c.fillRect(unit * (0.01 + j * 0.02), -unit * 0.047, unit * 0.014, unit * 0.017);
    c.restore();
  }
  c.fillStyle = linear(c, line, h, night ? ['#9b7288', '#334364', '#17213a'] : ['#f3a47a', '#8a526a', '#214355', '#101e37']);
  c.fillRect(0, line, w, h - line);
  for (let j = 0; j < 470; j++) {
    const x = rng() * w, y = line + rng() ** 2 * (h - line);
    c.fillStyle = j % 5 ? '#f7dcba24' : '#36174229';
    c.fillRect(x, y, rng() * unit * 0.108, 1 + rng() * 1.7);
  }
  for (const side of [-1, 1]) {
    c.save(); c.translate(w * 0.5, line); c.scale(side, 1);
    const end = w * 0.61;
    c.beginPath(); c.moveTo(unit * 0.04, 0); c.lineTo(end, h * 0.44); c.lineTo(end, -line); c.lineTo(w * 0.436, -line);
    c.quadraticCurveTo(w * 0.41, h * 0.018, unit * 0.04, 0); fill(c, '#2e345381');
    for (let j = 0; j < 9; j++) {
      const depth = (j + 1) / 10, x = depth * 0.56 * w, y = depth ** 2 * h * 0.49;
      const l = unit * (0.021 + 0.43 * depth ** 2);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - l); c.lineTo(x - l * 0.16, y - l);
      stroke(c, ink, 0.023 * l);
      dot(c, x - l * 0.16, y - l, 0.046 * l, cream);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + l * 0.25); stroke(c, '#ffe09969', l * 0.014);
    }
    c.restore();
  }
  for (let j = 0; j < 3; j++) {
    const y = h * (0.015 + 0.057 * j);
    c.beginPath(); c.moveTo(-5, y); c.quadraticCurveTo(w * 0.3, y + 0.114 * h, w + 5, y - 0.071 * h);
    stroke(c, j === 2 ? '#ee635d' : '#2b233eae', j === 2 ? 1.7 : 1);
  }
  for (let i = 0; i < 21; i++) {
    const x = w * rng(), y = (i % 2 ? 0.105 : 0.22) * h + rng() * 0.065 * h, r = unit * (0.006 + rng() * 0.03);
    if (Math.abs(x / w - 0.5) < 0.2) continue;
    if (late) drop(c, x, y, r * 0.75, rng() * 4, i % 3 ? '#ff9971' : sun);
    else {
      c.save(); c.translate(x, y); c.rotate(rng() - 0.5);
      umbrella(c, 0, 0, r, [rose, sun, sea, '#a05477'][i % 4]); c.restore();
    }
  }
}
