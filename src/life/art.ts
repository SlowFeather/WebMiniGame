import { TAU, random } from './levels';

export type Paint = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;
export const cream = '#fff5cb', sun = '#ffd17c', ink = '#18243e', rose = '#fc796d', sea = '#6defd6';

export function dot(c: Paint, x: number, y: number, radius: number, fill: Ink) {
  c.beginPath(); c.arc(x, y, radius, 0, TAU);
  c.fillStyle = fill; c.fill();
}
export function ring(c: Paint, x: number, y: number, r: number, line: Ink, width = 1, start = 0, end = TAU) {
  c.beginPath(); c.arc(x, y, r, start, end);
  c.lineWidth = width; c.strokeStyle = line; c.stroke();
}
export function stroke(c: Paint, color: Ink, width = 1) {
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
export function fill(c: Paint, color: Ink) { c.fillStyle = color; c.fill(); }
export function glow(c: Paint, x: number, y: number, r: number, color: string) {
  const gradient = c.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, color); gradient.addColorStop(1, color.slice(0, 7) + '00');
  dot(c, x, y, r, gradient);
}
export function linear(c: Paint, y1: number, y2: number, colors: string[]) {
  const g = c.createLinearGradient(0, y1, 0, y2);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
export function spark(c: Paint, x: number, y: number, r: number, color = cream) {
  c.save();
  c.translate(x, y);
  c.beginPath(); c.moveTo(0, -r);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(0, 0, r, 0);
    c.rotate(TAU / 4);
  }
  fill(c, color); c.restore();
}
export function drop(c: Paint, x: number, y: number, r: number, a: number, color: Ink) {
  c.save(); c.translate(x, y); c.rotate(a);
  c.beginPath(); c.moveTo(0, r);
  c.bezierCurveTo(-0.15 * r, 0.28 * r, -r, -0.5 * r, 0, -r);
  c.bezierCurveTo(r, -0.5 * r, 0.15 * r, 0.28 * r, 0, r);
  fill(c, color); c.restore();
}

// Each valley is painted into an off-screen plate, leaving only water, actors and motes to animate.
function plant(c: Paint, x: number, y: number, size: number, wind: number, rng: () => number) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.rotate(wind);
  const color = rng() < 0.3 ? '#58bfad' : '#327584';
  for (let n = 0; n < 6; n++) {
    const bend = (rng() - 0.56) * 1.8, h = 0.33 + rng() * 0.7;
    c.beginPath(); c.moveTo(0, 0);
    c.bezierCurveTo(bend * 0.08, -0.35, bend * 0.22, -h * 0.8, bend * 0.76, -h);
    c.bezierCurveTo(bend * 0.46, -h * 0.64, bend * 0.6, -0.28, 0, 0);
    fill(c, n % 2 ? color : '#1c4f65');
    stroke(c, '#97f7d746', 0.005);
  }
  for (let i = 0; i < 4; i++) {
    const h = 0.52 + rng() * 0.91, dx = rng() - 0.4;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-0.1, -0.7, dx, -h);
    stroke(c, '#c7cb98', 0.008);
    const bloom = rng() > 0.5 ? '#ff9070' : '#ffd685';
    drop(c, dx, -h, 0.08, dx, bloom);
    drop(c, dx - 0.035, -h + 0.015, 0.07, dx - 0.48, '#ef7165');
    drop(c, dx + 0.032, -h, 0.068, dx + 0.48, '#ffb378');
    dot(c, dx + 0.01, -h - 0.038, 0.028, cream);
  }
  c.restore();
}

function tree(c: Paint, x: number, y: number, s: number, mirror: number, rng: () => number) {
  c.save(); c.translate(x, y); c.scale(s * mirror, s);
  c.beginPath(); c.moveTo(-0.12, 0);
  c.bezierCurveTo(0.13, -0.42, -0.19, -0.76, 0.14, -1.14);
  c.bezierCurveTo(-0.08, -0.58, 0.15, -0.28, 0.1, 0);
  fill(c, '#443451');
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4, dx = Math.cos(a) * (0.25 + 0.34 * rng()), dy = -0.94 + Math.sin(a) * 0.3;
    c.beginPath(); c.moveTo(0, -0.42); c.quadraticCurveTo(dx * 0.35, dy + 0.3, dx, dy);
    stroke(c, '#563654', 0.03);
    const r = 0.16 + rng() * 0.17;
    for (let j = 0; j < 5; j++) {
      c.beginPath();
      c.ellipse(dx + r * (rng() - 0.5), dy - j * 0.032, r * (1.1 - j * 0.12), r * 0.49, -0.15, 0, TAU);
      fill(c, ['#903d65', '#bc5167', '#dd6165', '#f68466', '#ffbc80'][j]);
    }
    for (let j = 0; j < 7; j++) {
      const tx = dx + (rng() - 0.5) * 0.45, len = rng() * 0.41;
      c.beginPath(); c.moveTo(tx, dy); c.quadraticCurveTo(tx - 0.04, dy + len * 0.6, tx + 0.014, dy + len);
      stroke(c, '#fc9275ac', 0.005);
      drop(c, tx + 0.014, dy + len, 0.012, 0, sun);
    }
  }
  c.restore();
}

function cliffs(c: Paint, w: number, h: number, rng: () => number, side: number) {
  const top = ['#fa977d', '#dd7078', '#995271', '#523b65', '#263555', '#122e49'];
  const base = ['#fbb489', '#d6717c', '#9c5376', '#493e66', '#254a67', '#14324f'];
  c.save(); c.translate(w / 2, 0); c.scale(side, 1);
  const unit = Math.min(w * 0.93, h);
  for (let i = 0; i < 6; i++) {
    const foot = (0.435 + i * 0.1) * h;
    const edge = w * (0.05 + i * 0.046);
    const height = unit * (0.19 + i * 0.11 + rng() * 0.12);
    const slope = w * 0.19;
    const y = foot - height;
    c.beginPath(); c.moveTo(w / 2 + 3, foot + 8); c.lineTo(edge - 0.036 * w, foot);
    c.bezierCurveTo(edge + slope * 0.3, foot - 0.046 * h, edge - slope * 0.21, y + height * 0.4, edge + slope * 0.35, y + height * 0.22);
    c.bezierCurveTo(edge + slope * 0.59, y + height * 0.12, edge + slope * 0.51, y, edge + slope * 0.91, y);
    c.quadraticCurveTo(edge + slope * 1.14, y, w / 2 + 5, y - unit * (i > 3 ? 0.55 : 0.1));
    c.closePath();
    fill(c, linear(c, y, foot, [top[i], base[i], '#2f5268']));
    stroke(c, '#ffd49b94', 1.25);
    c.save(); c.clip();
    for (let j = 0; j < 18; j++) {
      const off = j * unit * 0.018;
      c.beginPath(); c.moveTo(edge + off - 0.08 * w, foot + 8);
      c.bezierCurveTo(edge + off * 0.98, foot - 0.05 * h, edge + off * 0.24, y + height * 0.45, edge + off * 0.87 + slope * 0.4, y + height * 0.22);
      c.quadraticCurveTo(edge + off + slope * 0.72, y, w * 0.66, y - unit * 0.24);
      stroke(c, j % 3 === 0 ? '#ffc6901e' : '#0a243f19', j % 4 ? 1 : unit * 0.012);
    }
    for (let j = 0; j < 150; j++) {
      const x = edge + rng() * w * 0.46;
      const p = y + rng() * height;
      if (j % 9 === 0) {
        c.fillStyle = '#ffd5ab10';
        c.fillRect(x, p, unit * 0.006, h * 0.065 * rng());
      } else dot(c, x, p, rng() * unit * 0.002, '#ffe6ad32');
    }
    c.restore();
    if (i === 3 && w / h > 0.7) tree(c, edge + 0.046 * w, foot - height * 0.25, 0.14 * unit, -1, rng);
    if (i > 2) {
      for (let j = 0; j < 16; j++) {
        const x = edge + rng() * w * 0.21;
        const b = foot + rng() * 0.045 * h;
        c.beginPath(); c.ellipse(x, b, unit * (0.017 + rng() * 0.07), unit * 0.022, -rng() * 0.5, 0, TAU);
        fill(c, j % 3 ? '#163b56' : '#246073');
        if (j % 2) plant(c, x, b, (0.035 + rng() * 0.09) * unit, -rng() * 0.55, rng);
      }
    }
  }
  // Hanging tendrils, with buds at their tips.
  for (let j = 0; j < 21; j++) {
    const x = w * (0.29 + rng() * 0.19), y = h * rng() * 0.39;
    c.beginPath(); c.moveTo(w * 0.54, -0.04 * h);
    c.bezierCurveTo(x + 0.02 * w, -0.05 * h, x - 0.04 * w, y * 0.57, x, y);
    stroke(c, '#70445f9e', unit * 0.0025);
    drop(c, x, y, unit * (0.005 + 0.017 * rng()), -0.35, j % 2 ? '#f0786e' : '#ffba78');
    dot(c, x - unit * 0.002, y, unit * 0.003, cream);
  }
  c.restore();
}

export function paintValley(c: Paint, w: number, h: number, seed: number, needle = true) {
  const rng = random(seed), unit = Math.min(w, h);
  const cx = w * 0.5, horizon = h * 0.415, cy = h * 0.255;
  const radius = Math.min(w * 0.156, h * 0.119);
  c.fillStyle = linear(c, 0, horizon, ['#76466d', '#e67976', '#ffbc81', '#fff1be']);
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = rng() * w, y = rng() * horizon, r = rng() * unit * 0.09;
    c.beginPath(); c.ellipse(x, y, r, r * rng() * 0.12, -0.09, 0, TAU); fill(c, '#ffeeb829');
  }
  glow(c, cx, cy, radius * 2.47, '#fff0bdad');
  for (let i = 0; i < 4; i++) ring(c, cx, cy, radius * (1.22 + 0.37 * i), '#ffefbc96', i === 1 ? 1.5 : 0.8);
  dot(c, cx, cy, radius, linear(c, cy - radius, cy + radius, ['#fffae3', '#fff2b0', '#ffbf78']));
  for (let i = 0; i < 55; i++) {
    const a = rng() * TAU, r = radius * Math.sqrt(rng()) * 0.92;
    dot(c, cx + Math.cos(a) * r, cy + Math.sin(a) * r, unit * 0.002, '#e4786626');
  }
  // A tiny needle suspended between the two shorelines.
  if (needle) {
    const arch = unit * 0.048;
    c.save(); c.translate(cx, cy + radius * 0.17);
    c.beginPath(); c.moveTo(-arch * 0.32, arch * 3); c.lineTo(-arch * 0.32, 0);
    c.arc(0, 0, arch * 0.32, Math.PI, TAU); c.lineTo(arch * 0.32, arch * 3);
    stroke(c, '#db725e', Math.max(2, arch * 0.11));
    c.beginPath(); c.moveTo(0, -arch * 1.9); c.lineTo(0, arch * 3.9);
    stroke(c, '#fff9dc', 1.5);
    spark(c, 0, -arch * 0.74, arch * 0.29, '#ff8663');
    c.restore();
  }
  for (let i = 0; i < 4; i++) {
    const y = horizon - (4 - i) * unit * 0.022;
    c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 8) {
      const wave = 0.5 * Math.sin(x * 0.022 + i * 51) + Math.cos(i * 3.3 - x * 0.008);
      c.lineTo(x, y - Math.abs(x - cx) * 0.17 + unit * 0.022 * wave);
    }
    c.lineTo(w, h); fill(c, ['#f8aa7d', '#ec8873', '#c46b78', '#855672'][i]);
  }
  c.fillStyle = linear(c, horizon, h, ['#ffce87', '#f28876', '#85557b', '#334e73', '#163d5a', '#102740']);
  c.fillRect(0, horizon, w, h);
  for (let i = 0; i < 630; i++) {
    const p = rng() ** 2, x = rng() * w, y = horizon + p * (h - horizon);
    c.beginPath(); c.ellipse(x, y, (0.001 + rng() * 0.039) * w, unit * (0.00025 + 0.0016 * p), 0, 0, TAU);
    fill(c, Math.abs(x - cx) < unit * (0.033 + rng() * 0.115) ? '#fff1b749' : '#ffcebf1e');
  }
  cliffs(c, w, h, rng, -1);
  cliffs(c, w, h, rng, 1);
  for (let i = 0; i < 180; i++) {
    const x = rng() * w, y = rng() * h;
    if (i % 15) dot(c, x, y, rng() * unit * 0.0022, '#fff4bd91');
    else spark(c, x, y, rng() * unit * 0.009);
  }
  for (const side of [-1, 1]) {
    c.save(); c.translate(side < 0 ? 0 : w, h); c.scale(-side, -1);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, h * 0.4);
    c.quadraticCurveTo(unit * 0.17, h * 0.025, w * 0.39, 0);
    fill(c, '#102a40'); c.restore();
    for (let i = 0; i < 14; i++) {
      const p = rng();
      plant(c, cx + side * w * (0.5 - p * 0.23), h * (0.86 + p * 0.18), unit * 0.18 * (1.3 - p),
        -side * rng() * 0.62, rng);
    }
  }
}
