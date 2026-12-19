const { Path } = require('rot-js');
const { activeBoard, landing } = require('../src/life/rooms');

const cache = new Map();
const directions = ['right', 'down', 'left', 'up'];

function roomRoute(room, stage, kit, limit = 12000) {
  const { width, height, goals } = room.board;
  const key = `${room.layout}:${stage.at}:${stage.boxes.join(',')}:${limit}`;
  if (cache.has(key)) return cache.get(key);
  const queue = [{ player: stage.at, boxes: stage.boxes, previous: null }];
  const seen = new Set();
  // Normal Sokoban dead-square pruning is not sound for fold gates. Search legal pushes
  // and merge equivalent walking regions; reconstruct individual footsteps only on success.
  for (let i = 0; i < queue.length && i < limit; i++) {
    const current = queue[i];
    const board = activeBoard(room, current.boxes);
    if (current.boxes.every(box => goals.includes(box))) {
      const segments = [];
      for (let node = current; node.previous; node = node.previous) {
        const { player, boxes } = node.previous;
        const walls = activeBoard(room, boxes).walls;
        const walk = new Path.AStar(node.push.support % width, Math.floor(node.push.support / width),
          (x, y) => x >= 0 && x < width && y >= 0 && y < height &&
            !walls.includes(y * width + x) && !boxes.includes(y * width + x), { topology: 4 });
        const steps = [];
        walk.compute(player % width, Math.floor(player / width), (x, y) => steps.push(x + y * width));
        if (steps[0] !== player) throw Error('Unreachable push');
        segments.push([...steps.slice(1), node.push.box]);
      }
      const route = segments.reverse().flat();
      if (cache.size >= 128) cache.clear();
      cache.set(key, route);
      return route;
    }
    const pushes = kit.enumeratePushes({ board, state: { player: current.player, boxes: current.boxes } });
    const region = `${current.boxes.join(',')}:${pushes.map(p => p.box * 4 + directions.indexOf(p.direction)).join(',')}`;
    if (seen.has(region)) continue;
    seen.add(region);
    for (const push of pushes) {
      const result = landing(room, current.boxes, push.box, push.destination);
      if (result) queue.push({ player: push.box, boxes: result.boxes, previous: current, push });
    }
  }
  if (queue.length > limit) throw Error('Room search budget exhausted');
}

module.exports = roomRoute;
