import { boardBox } from './ocean';
import { Journey } from './journey';
import { angle, clamp, neutral, TAU } from './levels';
import { albumHit } from './album';
import { addresses } from './town-art';
import { calendarCell } from './calendar';
import { ribbonRadius } from './lightline';

type Pointer = {
  id: number; x: number; y: number; lastX: number;
  start: number; moved: boolean; stick: boolean; orbit: boolean; bearing?: number
};
export function controls(game: Journey, hit: (x: number, y: number) => number | undefined, wake: () => void) {
  const app = document.getElementById('app')!;
  const joystick = document.getElementById('joystick')!;
  const thumb = document.getElementById('thumb')!;
  const action = document.getElementById('action')!;
  const pressed = new Set<string>();
  const vector = { x: 0, y: 0 };
  let pointer: Pointer | undefined;
  const blocked = () => game.paused || game.travelling || game.phase === 'choice' || game.phase === 'ending';
  const held = (a: string, b: string) => +(pressed.has(a) || pressed.has(b));
  const current = () => {
    const x = clamp(vector.x + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'));
    const y = clamp(vector.y + held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp'));
    if (game.flatRoom || !['carry', 'crossing', 'island'].includes(game.page.mode)) return { x, y };
    // UI movement is screen-relative. Protocol input stays in stable board coordinates.
    const yaw = game.cameraYaw - Math.atan2(0.09, 0.88);
    return { x: clamp(x * Math.cos(yaw) + y * Math.sin(yaw)), y: clamp(y * Math.cos(yaw) - x * Math.sin(yaw)) };
  };
  function push(use = false, tap?: number) {
    if (blocked()) return;
    game.gesture({ ...current(), action: use, tap });
    wake();
  }
  function reset() {
    pointer = undefined;
    pressed.clear();
    vector.x = vector.y = 0;
    thumb.style.transform = '';
    game.hold(neutral);
  }
  const valid = ['KeyA', 'KeyS', 'KeyD', 'KeyW', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Space', 'Enter', 'KeyP'];
  window.addEventListener('keydown', e => {
    if (blocked() || !valid.includes(e.code) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyP') {
      if (game.page.mode === 'score' && !e.repeat) push(false, game.round.map.width ** 2);
      return;
    }
    e.preventDefault();
    if (e.repeat) return;
    pressed.add(e.code);
    push(e.code === 'Space' || e.code === 'Enter');
  });
  window.addEventListener('keyup', e => {
    if (!pressed.delete(e.code) || blocked() || e.code === 'Space' || e.code === 'Enter') return;
    push();
  });
  window.addEventListener('blur', reset);
  const bearing = (e: PointerEvent) => {
    const { x, y } = boardBox(app.clientWidth, app.clientHeight);
    return Math.atan2(e.clientY - y, e.clientX - x);
  };
  function direct(e: PointerEvent) {
    if (!pointer || e.pointerId !== pointer.id) return;
    if (!pointer.stick && game.page.mode === 'ribbon') {
      const radius = ribbonRadius(app.clientWidth, app.clientHeight);
      push(false, Math.round(500 * (1 + clamp((e.clientX - app.clientWidth / 2) / radius))));
      return;
    }
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    const length = Math.hypot(dx, dy);
    if (pointer.orbit) {
      if (length < 4 && !pointer.moved) return;
      pointer.moved ||= length >= 4;
      if (pointer.moved) game.rotateCamera((pointer.lastX - e.clientX) / app.clientWidth * TAU * 0.72);
      pointer.lastX = e.clientX;
      wake();
      return;
    }
    const range = joystick.clientWidth * 0.294;
    if (length < 4 && !pointer.stick && !pointer.moved) return;
    pointer.moved ||= length >= 4;
    if (pointer.bearing !== undefined) {
      const next = bearing(e);
      game.gesture({ ...neutral, turn: angle(next - pointer.bearing) });
      pointer.bearing = next;
      wake();
      return;
    }
    vector.x = dx / Math.max(length, range);
    vector.y = dy / Math.max(length, range);
    thumb.style.transform = `translate(${vector.x * range}px,${vector.y * range}px)`;
    push();
  }
  app.addEventListener('pointerdown', e => {
    if (blocked() || e.button !== 0 || (e.target as Element).closest('button') || pointer) return;
    const stick = joystick.contains(e.target as Node);
    const rect = joystick.getBoundingClientRect();
    const x = stick ? rect.x + rect.width / 2 : e.clientX;
    const y = stick ? rect.y + rect.height / 2 : e.clientY;
    const { left, top, size } = boardBox(app.clientWidth, app.clientHeight);
    const onBoard = e.clientX >= left && e.clientX <= left + size &&
      e.clientY >= top && e.clientY <= top + size;
    pointer = { id: e.pointerId, stick, x, y, lastX: x, start: game.round.tick,
      moved: false, orbit: !stick && !onBoard && game.canOrbit };
    if (!stick && onBoard && (game.page.mode === 'knot' || game.page.mode === 'unwind')) pointer.bearing = bearing(e);
    app.setPointerCapture(e.pointerId);
    if (stick || game.page.mode === 'ribbon') direct(e);
  });
  app.addEventListener('pointermove', direct);
  app.addEventListener('pointerup', e => {
    if (e.pointerId !== pointer?.id) return;
    const { moved, stick, start, orbit, bearing: turn } = pointer;
    const swipe = current();
    pointer = undefined;
    vector.x = vector.y = 0;
    thumb.style.transform = '';
    if (blocked()) return;
    if (!stick && game.page.mode === 'ribbon') return;
    if (turn !== undefined && moved) return;
    if (orbit && moved) return;
    if (moved && !stick && game.round.tick - start < 11) {
      if (game.page.mode === 'undertow') push(true);
      else {
        game.swipe(swipe.x, swipe.y);
        push();
      }
      return;
    }
    if (moved || stick) { push(); return; }
    const x = e.clientX, y = e.clientY, { mode, width } = game.round.map;
    if (mode === 'duet') {
      push(false, x < app.clientWidth / 2 ? 0 : 1);
    } else if (mode === 'calendar') {
      const { left, top, size } = boardBox(app.clientWidth, app.clientHeight);
      const shift = game.round.map.week!.roles.findIndex((_, i) => {
        const pos = calendarCell(width, i);
        return Math.abs((x - left) / size - pos.x) < 0.47 / width && Math.abs((y - top) / size - pos.y) < 0.092;
      });
      if (shift >= 0) push(false, shift);
    } else if (mode === 'street') {
      const { left, top, size } = boardBox(app.clientWidth, app.clientHeight);
      const lot = addresses(game.round.map.houses!.length).findIndex(p =>
        Math.abs((x - left) / size - p.x) < 0.151 && Math.abs((y - top) / size - p.y) < 0.19);
      if (lot >= 0) push(false, lot);
    } else if (mode === 'score') {
      const { left, top, size } = boardBox(app.clientWidth, app.clientHeight);
      const col = Math.floor((x - left) * (width + 1) / size) - 1;
      const row = Math.floor((y - top) * (width + 1) / size) - 1;
      if (col === -1 && row === -1) push(false, width ** 2);
      else if (col >= 0 && col < width && row >= 0 && row < width) push(false, col + width * row);
    } else if (mode === 'mirror') {
      const { left, y: cy, size } = boardBox(app.clientWidth, app.clientHeight);
      const side = x < left + size / 2 ? 0 : 1;
      const state = game.round.stage;
      if (state.mode !== 'mirror') return;
      const at = side ? state.echo : state.at, step = size * 0.485 / width;
      const dx = x - (left + size * (0.25 + side * 0.5) + (at % width + 0.5 - width / 2) * step);
      const dy = y - (cy + (Math.floor(at / width) + 0.5 - width / 2) * step);
      if (Math.hypot(dx, dy) > 0.4 * step)
        push(false, Math.abs(dx) > Math.abs(dy) ? (dx > 0 !== (side === 1 && game.round.map.pair!.flip) ? 0 : 2) : dy > 0 ? 1 : 3);
    } else if (mode === 'album') {
      const { left, top, size } = boardBox(app.clientWidth, app.clientHeight);
      const tile = albumHit(game.round.map.memory!.stops.length, (x - left) / size, (y - top) / size);
      if (tile >= 0) push(false, tile);
    } else if (mode === 'ledger') {
      const { left, top, size } = boardBox(app.clientWidth, app.clientHeight);
      const col = Math.floor((x - left) * 3 / size);
      if (col >= 0 && col < 3 && y > top + 0.43 * size && y < top + 0.91 * size) push(false, col);
    } else if (mode === 'weave' || mode === 'maze' || mode === 'loom') {
      const { left, top, size } = boardBox(app.clientWidth, app.clientHeight);
      const col = Math.floor((x - left) * width / size), row = Math.floor((y - top) * width / size);
      if (col >= 0 && col < width && row >= 0 && row < width) push(false, col + width * row);
    } else if (game.flatRoom) {
      const { left, y: cy, size } = boardBox(app.clientWidth, app.clientHeight);
      const rows = game.round.map.room!.board.height;
      const col = Math.floor((x - left) * width / size), row = Math.floor((y - cy) * width / size + rows / 2);
      if (col >= 0 && col < width && row >= 0 && row < rows) push(false, col + width * row);
    } else if (mode === 'island' || mode === 'prism' || mode === 'carry' || mode === 'crossing') {
      const cell = hit(x, y);
      if (cell !== undefined && cell >= 0) push(false, cell);
    } else push(true);
  });
  app.addEventListener('pointercancel', e => { if (pointer?.id === e.pointerId) reset(); });
  action.addEventListener('pointerdown', e => { e.preventDefault(); push(true); });
  action.addEventListener('click', e => { if (e.detail === 0) push(true); });
  return reset;
}
