// A reference player for CI and tuning. Decisions use only the observation, never editing a save or the level.
const fs = require('node:fs');
const path = require('node:path');
const { Path } = require('rot-js');
const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function adjacent(cell, n) {
  const neighbors = [];
  for (const [dx, dy] of directions) {
    const x = cell % n + dx, y = Math.floor(cell / n) + dy;
    if (x >= 0 && y >= 0 && x < n && y < n) neighbors.push(y * n + x);
  }
  return neighbors;
}
function maze(map, state) {
  const route = [];
  const { width: n, walls, target } = map.board;
  let at = state.at;
  for (const goal of [...state.lights, target]) {
    const astar = new Path.AStar(goal % n, Math.floor(goal / n),
      (x, y) => x >= 0 && y >= 0 && x < n && y < n && !walls[x + y * n], { topology: 4 });
    astar.compute(at % n, Math.floor(at / n), (x, y) => {
      const cell = y * n + x;
      if (at !== cell) route.push(cell);
      at = cell;
    });
    if (at !== goal) throw Error('Unreachable maze checkpoint');
  }
  return route;
}

function island(map, state) {
  const { width, target, walls } = map.board;
  const graph = walls.map((_, i) => adjacent(i, width).filter(j => !walls[j]));
  const route = [], taken = new Set(state.path);
  const left = graph.map((_, i) => i).filter(i => !walls[i] && !taken.has(i));
  let attempts = 0;
  function solve(at) {
    if (++attempts > 500000) throw Error('Path search exhausted');
    if (at === target) return route.length === left.length;
    const degree = i => graph[i].reduce((sum, j) => sum + +!taken.has(j), 0);
    const choices = graph[at].filter(i => !taken.has(i)).sort((i, j) => degree(i) - degree(j));
    for (const i of choices) {
      if (i === target && route.length + 1 < left.length) continue;
      taken.add(i);
      route.push(i);
      const connected = new Set([i]);
      for (const v of connected) for (const p of graph[v]) if (!taken.has(p)) connected.add(p);
      if (connected.size === left.length + 1 - route.length &&
          !left.some(j => !taken.has(j) && j !== target && degree(j) + +graph[j].includes(i) < 2) && solve(i)) return true;
      route.pop();
      taken.delete(i);
    }
    return false;
  }
  if (!solve(state.at)) throw Error('Unreachable island exit');
  return route;
}

function weave(map, state) {
  const n = map.width;
  for (let first = 0; first < 1 << n; first++) {
    let bits = state.bits;
    const taps = [];
    for (let i = 0; i < n * n; i++) {
      if (!(i < n ? first & (1 << i) : bits & (1 << (i - n)))) continue;
      taps.push(i);
      for (const cell of [i, ...adjacent(i, n)]) bits ^= 1 << cell;
    }
    if (bits === 0) return taps;
  }
  throw Error('No switch solution');
}

function allocate(book, state) {
  const left = [...book.totals];
  const route = [];
  const seen = new Set();
  state.allocations.forEach((i, k) => left[i] -= book.slips[k]);
  function solve(index) {
    if (index === book.slips.length) return true;
    const key = left.join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    for (let i = 0; i < 3; i++) {
      const amount = book.slips[index];
      if (amount > left[i]) continue;
      left[i] -= amount;
      route.push(i);
      if (solve(index + 1)) return true;
      left[i] += amount;
      route.pop();
    }
    return false;
  }
  return solve(state.allocations.length) ? route : null;
}

function shoal({ map, stage: s, tick, cooldown }) {
  const gap = c => Math.hypot(c.x - s.x, c.y - s.y);
  const risk = c => gap(c) - c.size - s.size;
  const hazards = s.cells.filter(c => c.size > s.size).sort((a, b) => risk(a) - risk(b));
  const safe = c => hazards.reduce((cost, h) => cost + Math.max(0, h.size + s.size + 0.12 - Math.hypot(c.x - h.x, c.y - h.y)), gap(c));
  const food = s.cells.filter(c => c.size <= s.size).sort((a, b) => safe(a) - safe(b));
  const goal = s.eaten < map.quota ? food[0] : { x: Math.sin(tick / 134) * 0.55, y: -0.5 + Math.cos(tick / 119) * 0.17 };
  const [x, y] = [goal.x - s.x, goal.y - s.y].map(n => n / Math.max(0.001, gap(goal)));
  return { x, y, action: !cooldown && hazards.length > 0 && risk(hazards[0]) < 0.07 };
}

function duet(score, state) {
  const { stride } = require('../src/life/lightline');
  const [gold, jade, opposed] = score.marks[state.beat];
  const queue = [{ ...state, path: [] }];
  const seen = new Set();
  for (const current of queue) {
    if (current.gold === gold && current.jade === jade) return current.path;
    const token = (current.gold * score.slots + current.jade) * 2 + +current.swapped;
    if (seen.has(token)) continue;
    seen.add(token);
    queue.push({ ...current, swapped: !current.swapped, path: [...current.path, { action: true }] });
    for (const dir of [-1, 1]) {
      const [a, b] = stride(score.slots, current.gold, current.jade, current.swapped, opposed, dir);
      queue.push({ gold: a, jade: b, swapped: current.swapped, path: [...current.path, { tap: +(dir > 0) }] });
    }
  }
  throw Error('No path to the next double seal');
}

function unwind(wheel, state) {
  const { sectors: n, arcs, across, knots, exit } = wheel;
  const queue = [{ cell: state.cell, lit: state.lit, parent: -1 }];
  const visited = new Set([state.lit * arcs.length + state.cell]);
  for (let k = 0; k < queue.length; k++) {
    const { cell, lit } = queue[k];
    if (cell === exit && lit === (1 << knots.length) - 1) {
      const inputs = [];
      for (let i = k; i > 0; i = queue[i].parent) {
        const { turn } = queue[i];
        inputs.push(turn ? { turn: turn * wheel.step } : { action: true });
      }
      inputs.reverse();
      if (inputs[0]?.turn) inputs[0].turn -= state.offset * wheel.step;
      return inputs;
    }
    const base = cell - cell % n;
    for (const turn of [-1, 0, 1]) {
      const next = turn ? base + (cell + turn + n) % n : across[cell];
      if (next < 0 || turn && !arcs[turn > 0 ? cell : next]) continue;
      const knot = knots.indexOf(next);
      const mask = knot < 0 ? lit : lit | 1 << knot;
      const key = mask * arcs.length + next;
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push({ cell: next, lit: mask, parent: k, turn });
    }
  }
  throw Error('No route out of the tide wheel');
}

function agent(state, sokoban) {
  const { stage: s, map: m, tick } = state;
  const moves = [];
  const push = (input, frames = 1) => moves.push({ op: 'game.step', frames, input });
  const tap = tap => push({ tap });
  switch (s.mode) {
    case 'calendar': {
      const { plan } = require('../src/life/calendar');
      const route = plan(m.week, s.shifts) ?? plan(m.week);
      if (!route) throw Error(`No weekly plan in ${state.id}`);
      s.shifts.filter(i => !route.includes(i)).reverse().forEach(tap);
      route.filter(i => !s.shifts.includes(i)).forEach(tap);
      break;
    }
    case 'street': {
      if (s.done.includes(s.at)) {
        const i = m.houses.findIndex((_, k) => !s.done.includes(k));
        if (i >= 0) tap(i);
      }
      push({ action: true });
      break;
    }
    case 'score': {
      const solution = require('../src/life/recording').deduce(m.sheet);
      if (solution.includes(0)) throw Error(`Ambiguous score: ${state.id}`);
      if (s.pencil) tap(m.width ** 2);
      solution.forEach((mark, i) => { if ((mark === 1) !== (s.panes[i] === 1)) tap(i); });
      break;
    }
    case 'mirror': {
      const path = require('../src/life/recording').mirrorRoute(m.pair, s.at, s.echo);
      if (path) path.forEach(tap);
      else if (s.history.length) push({ action: true });
      else throw Error(`No paired route: ${state.id}`);
      break;
    }
    case 'album': {
      let weather = s.weather;
      for (let i = s.chosen.length; i < m.memory.stops.length; i++) {
        const required = s.rain >> i & 1;
        if (weather !== required) { push({ action: true }); weather = required; }
        tap(m.memory.sequence.indexOf(i));
      }
      break;
    }
    case 'loom': require('./loom-agent.cjs')(m, s).forEach(tap); break;
    case 'crossing': {
      let weather = s.weather;
      const route = maze(m, { at: s.at, lights: m.town.lights.slice(s.found) });
      for (const next of route) {
        const required = m.town.phase[next];
        if (required !== -1 && weather !== required) {
          push({ action: true });
          weather = required;
        }
        tap(next);
      }
      break;
    }
    case 'ledger': {
      const solution = allocate(m.book, s);
      if (solution) solution.forEach(tap);
      else push({ action: true });
      break;
    }
    case 'carry': {
      const kit = sokoban ?? require('miaoda-game-sokoban-core');
      if (m.room.mechanics?.length) {
        const route = require('./room-agent.cjs')(m.room, s, kit);
        if (route) route.forEach(tap);
        else if (s.history.length) push({ action: true });
        else throw Error(`No route through the floor devices in ${state.id}`);
        break;
      }
      const { solveSokoban } = kit;
      const result = solveSokoban({ board: m.room.board, state: { player: s.at, boxes: s.boxes } }, { maxNodes: 12000 });
      if (result.status !== 'solved') {
        if (!s.history.length) throw Error(`No solution in ${state.id}: ${result.status}`);
        push({ action: true });
        break;
      }
      let at = s.at;
      for (const direction of result.directions) {
        at += { up: -m.width, down: m.width, left: -1, right: 1 }[direction];
        tap(at);
      }
      break;
    }
    case 'maze': maze(m, s).forEach(tap); break;
    case 'island': island(m, s).forEach(tap); break;
    case 'weave': weave(m, s).forEach(tap); break;
    case 'duet': duet(m.duet, s).forEach(input => push(input)); break;
    case 'ribbon': {
      const { threadAt } = require('../src/life/lightline');
      const { duration, speed } = m.ribbon;
      const frames = Math.min(18, duration - tick);
      const delta = threadAt(m.ribbon, tick + frames) - s.x;
      const x = Math.min(1, Math.max(-1, delta / (frames * speed)));
      push(x || tick ? { x } : { tap: 500 }, frames);
      break;
    }
    case 'unwind': unwind(m.wheel, s).forEach(input => push(input)); break;
    case 'shoal': push(shoal(state), 4); break;
    case 'undertow': {
      const gate = m.course.rows[s.row];
      if (!gate) break;
      const offset = 215 + s.row * m.course.spacing - tick;
      if (s.phase !== gate.phase) {
        push({ action: true });
        if (offset > 1) push({}, offset - 1);
      } else push({}, offset);
      break;
    }
    case 'current': case 'table': {
      const runner = s.mode === 'current';
      const offset = 215 + s.row * (runner ? m.course.spacing : m.interval) - tick;
      const rng = (Math.imul(1664525, m.seed + s.row * 11357) + 1013904223) >>> 0;
      const gap = runner ? m.course.rows[s.row].gap : (m.dishes[s.meals] - Math.floor(rng * 3 / 4294967296) + 3) % 3;
      const delta = (gap - 1) * 0.76 - s.x;
      const stride = runner ? 0.038 : 0.037;
      const frames = Math.max(1, Math.min(offset, Math.ceil(Math.abs(delta) / stride)));
      push({ x: Math.min(1, Math.max(-1, delta / frames / stride)), action: offset === 215 && !delta }, frames);
      if (offset > frames) push({}, offset - frames);
      break;
    }
    case 'breath': {
      const length = m.rhythm.beats.length;
      const cycle = m.rhythm.beats.reduce((sum, beat) => sum + beat.period, 0);
      let ordinal = 0, start = Math.floor(tick / cycle) * cycle, local = tick % cycle;
      let offset = 0;
      while (ordinal < length - 1 && local >= offset + m.rhythm.beats[ordinal].period) {
        offset += m.rhythm.beats[ordinal].period;
        ordinal++;
      }
      ordinal += Math.floor(tick / cycle) * length;
      while (true) {
        const beat = m.rhythm.beats[ordinal % length];
        const beatStart = start + offset;
        const target = beatStart + Math.round(beat.period * beat.phase);
        if (target > tick && ordinal !== s.last) {
          const frames = target - tick;
          if (frames > 1) push({ x: 1 }, frames - 1);
          push({ action: true });
          break;
        }
        ordinal++;
        if (ordinal % length === 0) { start += cycle; offset = 0; }
        else offset += m.rhythm.beats[(ordinal - 1) % length].period;
      }
      break;
    }
    case 'knot': {
      const a = m.turns.slice(0, s.rings + 1).reduce((total, v) => total + v, s.turn);
      const turn = -Math.atan2(Math.sin(a), Math.cos(a));
      push({ x: Math.sign(turn) }, Math.max(1, Math.round(Math.abs(turn) / 0.042)));
      push({ action: true });
      break;
    }
    case 'prism': {
      let at = s.at;
      for (const end of s.lights) for (let bit = 1; bit < 16; bit <<= 1) {
        if ((at ^ end) & bit) { at ^= bit; tap(at); }
      }
      break;
    }
    default: throw Error(`Unsupported mode: ${s.mode}`);
  }
  return moves;
}

function choiceFor(choose, chapter) {
  return typeof choose === 'number' ? choose : choose[chapter] ?? 0;
}
function walk(game, choose = 0, chapterId) {
  if (typeof choose === 'number' ? choose !== 0 && choose !== 1 :
      !choose || typeof choose !== 'object' || Array.isArray(choose) ||
      Object.values(choose).some(value => value !== 0 && value !== 1)) throw Error('Expected binary choices');
  const call = cmd => {
    const result = game.execute(cmd);
    if (!result.ok) throw Error(result.error.message);
    return result.data;
  };
  const rows = [];
  const story = call({ op: 'game.story' });
  const choiceChapters = new Set(story.filter(c => c.choice).map(c => c.id));
  if (typeof choose === 'object' && Object.keys(choose).some(id => !choiceChapters.has(id)))
    throw Error('Unknown choice chapter');
  const itinerary = story.flatMap(c => c.pages.map(p => ({ chapter: c.id, id: p.id, address: p.address })));
  const run = itinerary.filter(p => chapterId === undefined || p.chapter === chapterId);
  if (!run.length) throw Error(`Unknown chapter ${chapterId}`);
  if (chapterId) {
    if (call({ op: 'game.state' }).preview) throw Error('Already in preview');
    const prior = story.slice(0, story.findIndex(c => c.id === chapterId)).filter(c => c.choice);
    call({ op: 'test.start', id: run[0].id, decisions: Object.fromEntries(prior.map(c =>
      [c.id, choiceFor(choose, c.id)])) });
  }
  try {
    for (const page of run) {
      let state = call({ op: 'game.observe' });
      const { id, elapsed, failures, stage } = state;
      if (id !== page.id || state.paused) throw Error(`Expected ${page.id}, got ${id} (${state.phase})`);
      let moves = 0;
      while (state.phase !== 'ending' && !state.transition && state.phase !== 'choice') {
        const plan = agent(state);
        if (!plan.length || moves > 5000) throw Error(`No progress: ${id} ${state.tick}`);
        for (const command of plan) {
          moves++;
          const result = call(command);
          if (result.transition || result.phase === 'choice') break;
        }
        state = call({ op: 'game.observe' });
      }
      if (state.phase === 'choice') call({ op: 'game.choose', option: choiceFor(choose, page.chapter) });
      let after = call({ op: 'game.step', frames: 94, input: {} });
      const next = itinerary[itinerary.indexOf(page) + 1];
      if (after.id === page.address?.street) {
        for (const cmd of agent(call({ op: 'game.observe' }))) { call(cmd); moves++; }
        after = call({ op: 'game.step', frames: 94, input: {} });
      }
      if (after.failures !== failures || (next ? after.id !== next.id : after.phase !== 'ending'))
        throw Error(`Failed ${id} after ${moves} commands`);
      rows.push({ chapter: page.chapter, id, mode: stage.mode, moves, ticks: after.elapsed - elapsed });
    }
    return rows;
  } finally {
    if (chapterId) call({ op: 'test.end' });
  }
}
function measure(rows) {
  return { pages: rows.length, modes: new Set(rows.map(r => r.mode)).size,
    inputs: rows.reduce((n, r) => n + r.moves, 0), simulatedSeconds: rows.reduce((n, r) => n + r.ticks, 0) / 60 };
}
module.exports = { agent, walk };
if (require.main === module) {
  try {
    const { values } = require('node:util').parseArgs({ options: {
      chapter: { type: 'string' }, choice: { type: 'string', default: '0' },
      decisions: { type: 'string' }, 'decisions-file': { type: 'string' }, json: { type: 'boolean' }
    } });
    if (!/^[01]$/.test(values.choice)) throw Error('Expected --choice 0 or 1');
    if (values.decisions && values['decisions-file']) throw Error('Use only one of --decisions or --decisions-file');
    const decisions = values['decisions-file'] ?
      JSON.parse(fs.readFileSync(path.resolve(values['decisions-file']), 'utf8')) :
      values.decisions ? JSON.parse(values.decisions) : Number(values.choice);
    require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
    const { Journey } = require('../src/life/journey');
    const rows = walk(new Journey(true), decisions, values.chapter);
    const chapters = Array.from(new Set(rows.map(r => r.chapter)), chapter =>
      ({ chapter, ...measure(rows.filter(r => r.chapter === chapter)) }));
    if (!values.json) console.table(values.chapter ? rows : chapters);
    console.log(JSON.stringify({ ok: true, ...measure(rows), ...(values.json && { chapters, rows }) }));
  } catch (e) { console.log(JSON.stringify({ ok: false, error: e.message })); process.exitCode = 1; }
}
