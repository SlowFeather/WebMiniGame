import type { SokobanBoard, SokobanLevel } from 'miaoda-game-sokoban-core';
import { z } from 'zod';

export const roomLayout = z.array(z.string().min(5).max(10).regex(/^[# .@$*+~O=<>^v]+$/))
  .min(4).max(10).refine(rows => !!rows.length && rows.length <= rows[0].length && rows.every(row => row.length === rows[0].length),
    'Room must be rectangular and no taller than its width');

export const arrows = '>v<^';
export const floorNames = {
  ice: '冰河让行李滑到岸边', wind: '风标让行李转向',
  fold: '折门把行李送到另一扇门', bridge: '金环亮起，断桥升起'
};
export type Floor = keyof typeof floorNames;
export type Room = SokobanLevel & {
  layout: string;
  tiles: string;
  folds: number[];
  bridges: number[];
  mechanics: Floor[];
};

export function roomMechanics(tiles: string): Floor[] {
  const kinds: Floor[] = [];
  if (tiles.includes('~')) kinds.push('ice');
  if (/[<>^v]/.test(tiles)) kinds.push('wind');
  if (tiles.includes('O')) kinds.push('fold');
  if (tiles.includes('=')) kinds.push('bridge');
  return kinds;
}

export function bridgeOpen(room: Room, boxes: readonly number[]) {
  return boxes.some(cell => room.board.goals.includes(cell));
}

export function activeBoard(room: Room, boxes: readonly number[]): SokobanBoard {
  if (!room.bridges.length || bridgeOpen(room, boxes)) return room.board;
  return { ...room.board, walls: [...room.board.walls, ...room.bridges].sort((a, b) => a - b) };
}

// A push is atomic. Walking across a decorated tile never moves the traveller.
export function landing(room: Room, boxes: readonly number[], from: number, destination: number) {
  const { width } = room.board;
  const walls = activeBoard(room, boxes).walls;
  const taken = (cell: number) => boxes.includes(cell) || walls.includes(cell);
  const path: number[] = [];
  let cell = destination, stride = cell - from;
  while (true) {
    if (path.includes(cell) || taken(cell)) return;
    path.push(cell);
    const tile = room.tiles[cell];
    if (tile === 'O') {
      cell = room.folds[0] === cell ? room.folds[1] : room.folds[0];
      if (taken(cell)) return;
      path.push(cell);
      break;
    }
    const wind = arrows.indexOf(tile);
    if (wind >= 0) stride = [1, width, -1, -width][wind];
    else if (tile !== '~') break;
    if (taken(cell + stride)) break;
    cell += stride;
  }
  const moved = boxes.map(box => box === from ? cell : box).sort((a, b) => a - b);
  if (room.bridges.length && !bridgeOpen(room, moved) &&
      (room.bridges.includes(from) || moved.some(box => room.bridges.includes(box)))) return;
  return { boxes: moved, path };
}
