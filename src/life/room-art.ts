import { cream, dot, fill, ink, ring, rose, sea, spark, stroke, sun, type Paint } from './art';
import { arrows, bridgeOpen, type Room } from './rooms';

export function paintWeatherBridge(c: Paint, rain: boolean, open: boolean) {
  c.fillStyle = rain ? (open ? '#40c8bd' : '#194e67') : (open ? '#f5a23a' : '#733849');
  c.fillRect(-0.5, -0.5, 1, 1);
  const mark = open ? ink : rain ? '#8de7ed' : '#ffce86';
  c.lineCap = 'round';
  for (const side of [-1, 1]) {
    c.fillStyle = open ? cream : mark;
    c.fillRect(-0.5, side * 0.432 - 0.033, 1, 0.066);
    if (rain) {
      const y = side * 0.14;
      c.beginPath(); c.moveTo(-0.31, y);
      c.bezierCurveTo(-0.16, y - 0.24, 0.16, y + 0.24, 0.31, y);
      stroke(c, mark, 0.093);
    }
  }
  if (!rain) {
    dot(c, 0, 0, 0.15, mark);
    for (let i = 0; i < 8; i++) {
      c.rotate(Math.PI / 4);
      c.beginPath(); c.moveTo(0.24, 0); c.lineTo(0.32, 0); stroke(c, mark, 0.06);
    }
  }
}

// One tile in local coordinates, shared by the overhead chart and the 3D tile textures.
export function paintFloor(c: Paint, tile: string, open: boolean) {
  const wind = arrows.indexOf(tile);
  c.fillStyle = wind >= 0 ? '#e67b60' : tile === '~' ? '#58bcc6' : tile === 'O' ? '#745596' : '#294967';
  c.fillRect(-0.5, -0.5, 1, 1);
  c.lineCap = c.lineJoin = 'round';
  if (wind >= 0) {
    c.save();
    c.rotate(wind * Math.PI / 2);
    for (const x of [-0.06, 0.24]) {
      c.beginPath(); c.moveTo(x - 0.21, -0.26); c.lineTo(x, 0); c.lineTo(x - 0.21, 0.26);
      stroke(c, cream, 0.102);
    }
    c.restore();
  } else if (tile === '~') {
    for (const offset of [-0.3, 0, 0.3]) {
      c.beginPath(); c.moveTo(-0.31, offset + 0.04);
      c.bezierCurveTo(-0.06, offset - 0.22, 0.08, offset + 0.2, 0.31, offset - 0.04);
      stroke(c, '#e3fff6', 0.062);
    }
  } else if (tile === 'O') {
    c.save(); c.rotate(Math.PI / 4);
    for (const r of [0.31, 0.19]) {
      c.strokeStyle = r > 0.2 ? '#ffbed3' : cream;
      c.lineWidth = 0.046; c.strokeRect(-r, -r, 2 * r, 2 * r);
    }
    c.restore(); spark(c, 0, 0, 0.14);
  } else if (tile === '=') {
    for (const side of [-1, 1]) {
      c.fillStyle = open ? sun : rose;
      c.fillRect(-0.5, side * 0.36 - 0.033, 1, 0.066);
    }
    if (open) {
      c.fillStyle = '#f6c586';
      for (let i = -2; i <= 2; i++) c.fillRect(i / 5 - 0.08, -0.31, 0.16, 0.62);
    } else {
      c.beginPath(); c.moveTo(-0.18, -0.18); c.lineTo(0.18, 0.18);
      c.moveTo(-0.18, 0.18); c.lineTo(0.18, -0.18); stroke(c, rose, 0.079);
    }
  }
}

export function paintRoom(c: Paint, size: number, room: Room, s: { at: number; boxes: number[] }) {
  const { width, height, goals } = room.board;
  const unit = size / width, open = bridgeOpen(room, s.boxes);
  c.save(); c.scale(unit, unit); c.translate((1 - width) / 2, (1 - height) / 2);
  for (let i = 0; i < room.tiles.length; i++) {
    const tile = room.tiles[i];
    c.save(); c.translate(i % width, Math.floor(i / width));
    c.fillStyle = '#343a54'; c.fillRect(-0.51, -0.51, 1.02, 1.02);
    c.scale(0.945, 0.945);
    if ('~O='.includes(tile) || arrows.includes(tile)) paintFloor(c, tile, open);
    else {
      c.fillStyle = tile === '#' ? '#347979' : goals.includes(i) ? '#743e55' :
        (i % width + Math.floor(i / width)) % 2 ? '#eeb684' : '#ffdcab';
      c.fillRect(-0.5, -0.5, 1, 1);
    }
    if (goals.includes(i)) ring(c, 0, 0, 0.41, s.boxes.includes(i) ? sea : sun, 0.063);
    if (s.boxes.includes(i)) {
      c.beginPath(); c.roundRect(-0.29, -0.29, 0.58, 0.58, 0.05);
      fill(c, '#c65239'); stroke(c, '#8d3f39', 0.048);
      c.fillStyle = cream;
      c.fillRect(-0.05, -0.29, 0.1, 0.58); c.fillRect(-0.29, -0.05, 0.58, 0.1);
    }
    if (s.at === i) {
      dot(c, 0, 0, 0.34, ink); dot(c, 0, 0, 0.28, rose); spark(c, 0, 0, 0.23);
    }
    c.restore();
  }
  c.restore();
}
