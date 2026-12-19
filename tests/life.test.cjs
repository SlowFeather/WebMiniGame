const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const { Journey, transitionTicks } = require('../src/life/journey');
const { pages, chapters, resolvePage } = require('../src/life/story');
const { expectedPacing, targetMs: designTargetMs } = require('../src/life/pacing');
const { agent, walk } = require('../tools/life-agent.cjs');
const roomRoute = require('../tools/room-agent.cjs');
const { auditPacing, targetMs } = require('../tools/pacing-audit.cjs');

test('AI browser CLI publishes an input schema with optional route defaults', () => {
  const output = execFileSync(process.execPath, [path.resolve(__dirname, '../tools/ai.cjs'),
    'life', '--op', 'cli.schema'], { encoding: 'utf8' });
  const schema = JSON.parse(output).data;
  const play = schema.oneOf.find(command => command.properties.op.const === 'cli.play');
  assert.deepEqual(play.required, ['op']);
  assert.ok(play.properties.decisions);
});

test('life capabilities describe the playable dimensions and AI-safe features', () => {
  const game = new Journey(true);
  const result = game.execute({ op: 'capabilities' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.story.dimensions, [1, 2, 3, 4]);
  assert.equal(result.data.story.pages, pages.length);
  assert.equal(result.data.story.modes.length, 22);
  assert.ok(result.data.story.modes.includes('unwind'));
  assert.deepEqual([...new Set(result.data.story.dimensionArc.map(entry => entry.dimension))], [1, 2, 3, 4]);
  assert.ok(result.data.story.dimensionArc.every((entry, i, arc) => !i || entry.dimension >= arc[i - 1].dimension));
  assert.equal(result.data.features.automaticSave, true);
  assert.equal(result.data.features.skipCurrent, true);
  assert.equal(result.data.features.pacingPlan, true);
  assert.equal(result.data.features.cameraOrbit, true);
});

test('the opening identifies the one-dimensional avatar and the distant moon beyond the first passage', () => {
  const game = new Journey(true);
  const opening = game.execute({ op: 'game.observe' }).data;
  assert.equal(opening.id, 'tide-1');
  assert.equal(opening.dimension, 1);
  assert.equal(chapters[0].title, '一粒向光');
  assert.equal(chapters[0].age, '微光 · 一维点');
  assert.deepEqual(chapters[0].pages.map(page => page.mode), ['current', 'undertow', 'ribbon', 'duet']);
  assert.ok(chapters[0].pages.every(page => require('../src/life/story').dimension(page.mode) === 1));
  assert.match(opening.text, /一维的潮道/);
  assert.match(chapters[0].pages[3].line, /未开口的月/);
  const forbidden = /精子|阴道|子宫|卵子|胚胎|胎动|绕颈|羊水|脐带|宫缩|分娩|受精|受孕|怀孕|怀胎|胎儿|产房|出生|奶瓶|冲奶|尿布|摇篮|呼吸|心跳/;
  assert.doesNotMatch(JSON.stringify(chapters), forbidden);
  for (const chapter of chapters) {
    assert.doesNotMatch(chapter.title, forbidden, chapter.id);
    assert.doesNotMatch(chapter.age, forbidden, chapter.id);
    chapter.choice?.forEach(text => assert.doesNotMatch(text, forbidden, chapter.id));
    for (const page of chapter.pages) {
      assert.doesNotMatch(page.title, forbidden, page.id);
      assert.doesNotMatch(page.line, forbidden, page.id);
      if (page.alternate) {
        assert.doesNotMatch(page.alternate.title, forbidden, page.id);
        assert.doesNotMatch(page.alternate.line, forbidden, page.id);
      }
    }
  }
});

test('the paper island, moon contract and white harbour persist across choices, stops and puzzle labels', () => {
  const game = new Journey(true);
  const literal = /子宫|精子|卵子|胚胎|小学|高中|高考|大学|学校|老师|考场|准考证|答题卡|家长会|学费|房贷|还贷|贷款|房租|工资|工位|结婚|婚礼|诊所|病房|护士|墓碑|墓园/;
  const motifs = { school: '纸岛', debt: '月契', work: '造窗', autumn: '白港', stone: '无字' };
  for (const option of [0, 1]) {
    const branches = {};
    for (const chapter of chapters) {
      const scenes = [];
      for (const page of chapter.pages) {
        game.selectLevel(page.id, branches);
        const { text, map, progression } = game.execute({ op: 'game.observe' }).data;
        const surface = JSON.stringify([chapter.age, chapter.title, chapter.choice, game.page.title,
          game.page.quest?.title, text, map.town?.stops, map.houses, map.book?.names, map.week?.names, progression]);
        assert.doesNotMatch(surface, literal, page.id);
        if (page.address) assert.doesNotMatch(surface, /返回 [a-z]/, page.id);
        scenes.push(surface);
      }
      if (motifs[chapter.id]) assert.ok(scenes.join('').includes(motifs[chapter.id]), chapter.id);
      if (chapter.choice) branches[chapter.id] = option;
    }
    game.endPreview();
  }
});

test('phase gates punish the wrong phase and the observation-driven player clears the opening', () => {
  const { Round, level } = require('../src/life/levels');
  const page = pages.find(entry => entry.id === 'tide-2');
  const wrong = new Round(level(page, 31));
  assert.equal(wrong.stage.phase, 0);
  assert.equal(wrong.map.course.rows[0].phase, 1);
  for (let i = 0; i < 215; i++) wrong.step({ x: 0, y: 0, action: false });
  assert.equal(wrong.stage.row, 1);
  assert.equal(wrong.health, 2);

  const game = new Journey(true);
  const rows = walk(game, 0, 'tide');
  assert.equal(new Set(rows.map(row => row.mode)).size, 4);
  assert.ok(rows.every(row => row.id.startsWith('tide-')));
});

test('the ribbon rewards time on the line, preserves pointer aim and rejects impossible saves', () => {
  const game = new Journey(true);
  for (let n = 0; n < 2; n++) {
    game.skipCurrent();
    game.execute({ op: 'game.step', frames: transitionTicks });
  }
  const { ribbon } = game.round.map;
  game.execute({ op: 'game.step', frames: 10, input: { tap: 0 } });
  assert.equal(game.round.stage.aim, -1);
  const save = game.export();
  const copy = new Journey(true);
  copy.import(save);
  for (const bad of [{ caught: 11 }, { stars: 1 }, { x: 0.99 }]) {
    const other = structuredClone(save);
    Object.assign(other.slots['tide-3'].stage, bad);
    assert.throws(() => copy.import(other));
  }
  const drift = { op: 'game.step', input: {}, frames: ribbon.span - 10 };
  assert.deepEqual(game.execute(drift), copy.execute(drift));
  assert.equal(game.round.health, 2);
  assert.equal(game.round.stage.stars, 0);
  game.execute({ op: 'game.step', frames: 1, input: { action: true } });
  assert.equal(game.round.shield, 44);
  assert.equal(game.round.stage.aim, null);
  for (let i = 0; !game.travelling && i < 240; i++)
    for (const cmd of agent(game.execute({ op: 'game.observe' }).data)) assert.ok(game.execute(cmd).ok);
  assert.equal(game.fraction, 1);
  assert.equal(game.round.health, 3);
  assert.equal(game.round.stage.stars, ribbon.pins.length - 2);
  const legacy = structuredClone(save);
  legacy.revisions['tide-3'] = 'current:3:0';
  legacy.slots['tide-3'].stage = { mode: 'current', row: 0, stars: 0, x: 0 };
  copy.import(legacy);
  assert.equal(copy.phase, 'ready');
  assert.equal(copy.round.stage.mode, 'ribbon');
  assert.deepEqual(copy.export().slots['tide-2'], save.slots['tide-2']);
});

test('double seals exchange strides, change direction, sleep and merge into the second dimension', () => {
  const game = new Journey(true);
  for (let n = 0; n < 3; n++) {
    game.skipCurrent();
    game.execute({ op: 'game.step', frames: transitionTicks });
  }
  const step = (input, frames = 1) => game.execute({ op: 'game.step', frames, input }).data.stage;
  const move = () => step({ tap: 1 });
  assert.equal(move().gold, 2);
  assert.equal(move().beat, 1);
  assert.equal(step({ action: true }).swapped, true);
  assert.equal(move().jade, 4);
  const restored = new Journey(true);
  const save = game.export();
  restored.import(save);
  assert.deepEqual(restored.round.stage, game.round.stage);
  for (const bad of [{ gold: 9 }, { beat: 8 }, { fromJade: 10 }, { gold: 6, jade: 2 }]) {
    const other = structuredClone(save);
    Object.assign(other.slots['tide-4'].stage, bad);
    assert.throws(() => restored.import(other));
  }
  assert.equal(move().beat, 2);
  assert.equal(move().jade, 4);
  step({}, 360);
  assert.equal(game.continuous, false);
  for (let i = 0; i < 10 && !game.travelling; i++)
    for (const cmd of agent(game.execute({ op: 'game.observe' }).data)) assert.ok(game.execute(cmd).ok);
  assert.equal(game.round.stage.gold, game.round.stage.jade);
  assert.equal(game.round.stage.beat, game.round.map.duet.marks.length);
  assert.deepEqual(game.dimensionShift, { from: 1, to: 2, progress: 0 });
});

test('authored light lines reject impossible corners, premature joins and mismatched overrides', () => {
  const game = new Journey(true);
  const preview = override => game.execute({ op: 'test.start', id: 'tide-4', override });
  for (const mark of [[8, 0, false], [0, 0, true], [1, 1, false], [9, 2, false], [0, 8, true]])
    assert.equal(preview({ duet: { slots: 9, marks: [mark, [4, 4, true]] } }).ok, false);
  const ribbon = { pins: [0, -80, 80, 0], span: 96 };
  assert.equal(preview({ ribbon }).ok, false);
  assert.equal(preview({ mode: 'ribbon', ribbon: { ...ribbon, span: 80 } }).ok, false);
  assert.equal(game.preview, false);
  assert.ok(preview({ mode: 'ribbon', ribbon, challenge: 8 }).ok);
  for (let i = 0; !game.travelling && i < 30; i++)
    for (const cmd of agent(game.execute({ op: 'game.observe' }).data)) assert.ok(game.execute(cmd).ok);
  assert.equal(game.round.stage.stars, 3);
  assert.ok(game.travelling);
});

test('every rain chime gets its own chart and the first screen touch only starts the music', () => {
  const { level, rhythmBeat } = require('../src/life/levels');
  const rainPages = pages.filter(page => page.mode === 'breath');
  const charts = rainPages.map(page => {
    let seed = 5381;
    for (const char of page.id) seed = Math.imul(seed, 33) ^ char.charCodeAt(0);
    return JSON.stringify(level(page, seed >>> 0).rhythm.beats);
  });
  assert.equal(new Set(charts).size, charts.length);

  const game = new Journey(true);
  assert.equal(game.execute({ op: 'test.start', id: 'birth-1' }).ok, true);
  const opening = game.execute({ op: 'game.observe' }).data;
  assert.equal(opening.map.rhythm.beats.length, 4 + opening.map.rank * 2);
  assert.equal(game.execute({ op: 'game.step', frames: 1, input: { action: true } }).ok, true);
  let state = game.execute({ op: 'game.observe' }).data;
  assert.equal(state.phase, 'play');
  assert.equal(state.stage.beats, 0);
  assert.equal(state.health, 3);

  const target = Math.round(opening.map.rhythm.beats[0].period * opening.map.rhythm.beats[0].phase);
  assert.ok(rhythmBeat(opening.map, target).phase > 0);
  assert.equal(game.execute({ op: 'game.step', frames: target - state.tick - 1, input: {} }).ok, true);
  assert.equal(game.execute({ op: 'game.step', frames: 1, input: { action: true } }).ok, true);
  state = game.execute({ op: 'game.observe' }).data;
  assert.equal(state.stage.beats, 1);
  assert.equal(state.stage.last, 0);
});

test('design pacing keeps the planned campaign near the 22 hour target without claiming player time', () => {
  const design = expectedPacing(chapters, pages);
  assert.equal(design.targetMs, designTargetMs);
  assert.ok(Math.abs(design.targetDeltaMs) < 60 * 60 * 1000);
  assert.equal(design.pages.length, pages.length);
  assert.equal(design.chapters.length, chapters.length);
  assert.equal(design.chapters.filter(row => row.choiceMs > 0).length, 6);
});

test('every story node exposes progressive content and can be selected without touching the save', () => {
  const game = new Journey(false);
  const before = game.export();
  const catalog = game.execute({ op: 'game.levels' });
  assert.equal(catalog.ok, true);
  assert.equal(catalog.data.length, pages.length);
  assert.ok(catalog.data.every(row => row.progression.additions.length > 0));
  assert.equal(catalog.data.at(-1).dimension, 4);
  assert.equal(catalog.data[0].storyDimension, 1);
  assert.equal(catalog.data.find(row => row.chapter === 'sea').storyDimension, 2);
  assert.equal(catalog.data.find(row => row.chapter === 'birth').storyDimension, 3);
  assert.equal(catalog.data.at(-1).storyDimension, 4);
  const story = game.execute({ op: 'game.story' }).data;
  assert.equal(story.flatMap(chapter => chapter.pages).length, pages.length);
  assert.ok(story.every(chapter => chapter.pages.every(page => page.progression?.label)));
  for (const entry of catalog.data) {
    const selected = game.execute({ op: 'game.level.select', id: entry.id });
    assert.equal(selected.ok, true, entry.id);
    assert.equal(selected.data.id, entry.id);
    assert.equal(game.preview, true);
    assert.equal(game.execute({ op: 'game.level.exit' }).ok, true, entry.id);
    assert.equal(game.preview, false);
  }
  assert.deepEqual(game.export(), before);
  assert.equal(game.execute({ op: 'game.level.select', id: 'echo-4' }).ok, true);
  assert.equal(game.execute({ op: 'save.export' }).ok, false);
  assert.equal(game.execute({ op: 'game.observe' }).data.progression.dimension, 4);
  assert.equal(game.execute({ op: 'game.level.exit' }).ok, true);
  assert.deepEqual(game.export(), before);
});

test('chapter filters preview either route for every branched level without unlocking preview checkpoints', () => {
  const game = new Journey(true);
  const initial = game.export();
  const variants = new Set();
  for (const chapter of chapters) {
    const defaults = game.execute({ op: 'game.levels', chapter: chapter.id }).data;
    assert.deepEqual(defaults.map(row => row.id), chapter.pages.map(page => page.id));
    for (const base of chapter.pages.filter(page => page.alternate)) for (const option of [0, 1]) {
      const decisions = { [base.alternate.chapter]: option };
      const request = { op: 'game.levels', chapter: chapter.id, decisions };
      const entry = game.execute(request).data.find(row => row.id === base.id);
      assert.deepEqual(entry.variant, { chapter: base.alternate.chapter, option });
      assert.equal(entry.title, (option ? base.alternate : base).title);
      const selected = game.execute({ op: 'game.level.select', id: entry.id, decisions }).data;
      assert.equal(selected.title, entry.title);
      assert.equal(selected.stage.mode, entry.mode);
      const current = game.execute(request).data;
      assert.deepEqual(current.filter(row => row.preview).map(row => row.id), [entry.id]);
      assert.ok(current.every(row => !row.unlocked));
      assert.ok(game.execute({ op: 'game.level.exit' }).ok);
      variants.add(`${entry.id}:${option}`);
    }
  }
  assert.equal(variants.size, 2 * pages.filter(p => p.alternate).length);
  assert.equal(game.execute({ op: 'game.levels', chapter: 'nowhere' }).ok, false);
  assert.equal(game.execute({ op: 'game.levels', chapter: 'tide', decisions: { exam: 1 } }).ok, false);
  assert.deepEqual(game.export(), initial);
});

test('story, level catalog and pacing resolve the same branch without changing the save', () => {
  const game = new Journey(true);
  const before = game.export();
  const decisions = Object.fromEntries(chapters.filter(c => c.choice).map(c => [c.id, 1]));
  const route = pages.map(page => resolvePage(page, decisions));
  const design = expectedPacing(chapters, route);
  const story = game.execute({ op: 'game.story', decisions }).data.flatMap(c => c.pages);
  const catalog = game.execute({ op: 'game.levels', decisions }).data;
  const pacing = game.execute({ op: 'game.pacing', decisions }).data;
  assert.equal(pacing.expected.totalMs, design.totalMs);
  for (const [index, page] of route.entries()) {
    const entry = catalog[index], scene = story[index], duration = pacing.pages[index];
    assert.equal(scene.title, page.title);
    assert.equal(scene.line, page.line);
    for (const key of ['id', 'title', 'mode', 'challenge', 'dimension', 'storyDimension'])
      assert.equal(scene[key], entry[key], `${page.id}.${key}`);
    assert.equal(duration.title, entry.title);
    assert.equal(duration.expectedMs, design.pages[index].expectedMs);
    assert.deepEqual(duration.progression, scene.progression);
  }
  for (const op of ['game.story', 'game.pacing'])
    assert.equal(game.execute({ op, decisions: { tide: 1 } }).ok, false);
  assert.deepEqual(game.export(), before);
  const branch = pages.find(p => p.alternate);
  game.selectLevel(branch.id, { [branch.alternate.chapter]: 1 });
  assert.equal(game.story()[branch.chapter].pages[branch.part].title, branch.alternate.title);
  assert.equal(game.pacing().pages.find(p => p.id === branch.id).title, branch.alternate.title);
});

test('opening the last door first preserves missing houses across a cold save and a bookmark', () => {
  const game = new Journey(true);
  const send = cmd => {
    const result = game.execute(cmd);
    assert.ok(result.ok, result.error?.message);
    return result.data;
  };
  const advance = () => send({ op: 'game.step', frames: 94, input: {} });
  const play = () => {
    while (!game.travelling && game.phase !== 'choice') {
      const commands = agent(send({ op: 'game.observe' }));
      assert.ok(commands.length > 0);
      for (const cmd of commands) { send(cmd); if (game.travelling || game.phase === 'choice') break; }
    }
    if (game.phase === 'choice') send({ op: 'game.choose', option: 0 });
    advance();
  };
  for (let i = 0; game.page.id !== 'canal' && i < 200; i++) play();
  const lots = game.page.houses;
  assert.equal(lots.length, 4);
  for (const house of [3, 1, 2, 0]) {
    assert.equal(game.page.id, 'canal');
    if (game.round.stage.at !== house) send({ op: 'game.step', frames: 1, input: { tap: house } });
    send({ op: 'game.step', frames: 1, input: { action: true } });
    assert.equal(advance().id, lots[house].start);
    play();
    const here = game.page.id;
    game.import(JSON.parse(JSON.stringify(game.export())));
    assert.equal(game.page.id, here);
    if (house === 3) {
      assert.equal(send({ op: 'save.list' }).some(row => row.id === lots[0].start), false);
      assert.equal(game.execute({ op: 'save.load', id: lots[0].start }).ok, false);
      game.restore('tin-glass');
      assert.equal(game.bookmark, here);
      game.returnToBookmark();
      assert.equal(game.page.id, here);
    }
    for (let i = 0; game.page.address && i < 24; i++) play();
  }
  assert.equal(game.page.id, 'yard-sail');
  game.import(game.export());
  assert.deepEqual(send({ op: 'game.letters' }).filter(row => row.street === '水沟尽头').map(row => row.name),
    ['旧邮筒', '豆花车', '照相棚', '风筝铺']);
});

test('an earlier choice changes actual gameplay and previews reject future decisions without entering test mode', () => {
  const game = new Journey(true);
  assert.equal(game.execute({ op: 'test.start', id: 'breakwater-site', decisions: { debt: 1 } }).ok, false);
  assert.equal(game.preview, false);
  const first = walk(game, 0, 'campus'), second = walk(game, 1, 'campus');
  const mode = rows => rows.find(r => r.id === 'breakwater-site').mode;
  assert.equal(mode(first), 'island');
  assert.equal(mode(second), 'score');
  assert.equal(game.current, 0);
});

test('route-specific choices resolve every story branch independently', () => {
  const decisions = { yard: 1, voice: 0, exam: 1, debt: 1, vows: 0, daughter: 1 };
  const rows = walk(new Journey(true), decisions);
  for (const page of pages.filter(entry => entry.alternate)) {
    const selected = decisions[page.alternate.chapter] ?? 0;
    assert.equal(rows.find(row => row.id === page.id).mode,
      selected ? page.alternate.mode : page.mode, page.id);
  }
  assert.throws(() => walk(new Journey(true), { unknown: 1 }), /Unknown choice chapter/);
});

test('every adjacent level changes gameplay on all choice routes', () => {
  const choices = chapters.filter(chapter => chapter.choice).map(chapter => chapter.id);
  for (let route = 0; route < 2 ** choices.length; route++) {
    const decisions = Object.fromEntries(choices.map((id, bit) =>
      [id, Math.floor(route / 2 ** bit) % 2]));
    const rows = pages.map(page => resolvePage(page, decisions));
    for (let i = 1; i < rows.length; i++)
      assert.notEqual(rows[i].mode, rows[i - 1].mode, `${rows[i - 1].id} -> ${rows[i].id}, route ${route}`);
  }
  for (const page of pages.filter(entry => entry.alternate))
    assert.notEqual(page.mode, page.alternate.mode, `${page.id} keeps the same mode in its alternate route`);
});

test('every 4D route has a distinct target sequence, even at the same challenge rank', () => {
  const { level } = require('../src/life/levels');
  const prismPages = pages.filter(page => page.mode === 'prism');
  const signatures = prismPages.map(page => {
    let seed = 5381;
    for (const char of page.id) seed = Math.imul(seed, 33) ^ char.charCodeAt(0);
    return JSON.stringify(level(page, seed >>> 0).targets);
  });
  assert.equal(new Set(signatures).size, prismPages.length);
});

test('all sixteen carry maps are unique, solvable, and use their advertised floor mechanics', () => {
  const { level, Round } = require('../src/life/levels');
  const { activeBoard, bridgeOpen, landing } = require('../src/life/rooms');
  const sokoban = require('miaoda-game-sokoban-core');
  const carryPages = [
    ...pages.filter(page => page.mode === 'carry'),
    ...pages.filter(page => page.alternate?.mode === 'carry')
      .map(page => resolvePage(page, { [page.alternate.chapter]: 1 }))
  ];
  const layouts = carryPages.map(page => page.room.join('/'));
  assert.equal(carryPages.length, 16);
  assert.equal(new Set(layouts).size, carryPages.length);

  for (const page of carryPages) {
    let seed = 5381;
    for (const char of page.id) seed = Math.imul(seed, 33) ^ char.charCodeAt(0);
    const map = level(page, seed >>> 0), { room } = map, round = new Round(map);
    const route = roomRoute(room, round.stage, sokoban);
    assert.ok(route?.length, `${page.id} has a route`);
    const used = new Set();
    let bridgeOpened = bridgeOpen(room, round.stage.boxes);
    let bridgeCrossed = false;

    for (const tap of route) {
      const beforeAt = round.stage.at;
      const beforeBoxes = [...round.stage.boxes];
      const wasOpen = bridgeOpen(room, beforeBoxes);
      if (wasOpen && room.tiles[tap] === '=') bridgeCrossed = true;
      round.step({ x: 0, y: 0, action: false, tap });
      const afterBoxes = round.stage.boxes;
      const from = beforeBoxes.find(cell => !afterBoxes.includes(cell));
      const to = afterBoxes.find(cell => !beforeBoxes.includes(cell));
      if (from === undefined || to === undefined) continue;
      const movement = landing(room, beforeBoxes, from, tap + tap - beforeAt);
      if (!movement) continue;
      if (movement.path.some(cell => room.tiles[cell] === '~') && movement.path.length > 1) used.add('ice');
      if (movement.path.some(cell => '><^v'.includes(room.tiles[cell])) && movement.path.length > 1) used.add('wind');
      if (room.folds.length === 2 && room.folds.every(cell => movement.path.includes(cell))) used.add('fold');
      const isOpen = bridgeOpen(room, afterBoxes);
      bridgeOpened ||= isOpen;
      if (wasOpen && movement.path.some(cell => room.tiles[cell] === '=')) bridgeCrossed = true;
    }

    assert.ok(round.stage.boxes.every(cell => room.board.goals.includes(cell)), `${page.id} solves`);
    if (room.mechanics.includes('bridge')) assert.ok(bridgeOpened, `${page.id} activates its bridge`);
    for (const mechanic of room.mechanics) {
      if (mechanic === 'bridge') continue;
      assert.ok(used.has(mechanic), `${page.id} route uses ${mechanic}`);
    }
    if (room.mechanics.includes('bridge')) assert.ok(bridgeCrossed, `${page.id} crosses its raised bridge`);
    const walls = activeBoard(room, round.stage.boxes).walls;
    assert.ok(round.stage.boxes.every(cell => !walls.includes(cell)), `${page.id} keeps boxes on open cells`);
  }
});

test('legacy carry checkpoints without a layout migrate on their original floor', () => {
  const { level, Round } = require('../src/life/levels');
  const { roomAt } = require('../src/life/household');
  const game = new Journey(true);
  walk(game, 0);
  assert.equal(game.phase, 'ending');
  game.restore('voice-4');

  const save = game.export();
  const slot = save.slots['voice-4'];
  let seed = 5381;
  for (const char of slot.id) seed = Math.imul(seed, 33) ^ char.charCodeAt(0);
  const page = resolvePage(pages.find(entry => entry.id === slot.id), slot.choices);
  const oldMap = level({ ...page, room: undefined }, seed >>> 0);
  slot.stage = new Round(oldMap).stage;
  delete slot.stage.layout;
  slot.tick = 1;
  slot.phase = 'play';

  const restored = new Journey(true);
  restored.import(save);
  assert.equal(restored.page.id, 'voice-4');
  assert.equal(restored.round.map.room.layout, roomAt(page.challenge).layout);
  assert.equal(restored.round.stage.layout, roomAt(page.challenge).layout);
});

test('camera orbit is controllable while 3D and disabled by the room overhead setting', () => {
  const game = new Journey(true);
  assert.ok(game.execute({ op: 'test.start', id: 'birth-2' }).ok);
  assert.ok(game.execute({ op: 'game.camera', yaw: 1.2 }).ok);
  assert.equal(game.execute({ op: 'game.observe' }).data.camera.yaw, 1.2);
  assert.ok(game.execute({ op: 'game.level.exit' }).ok);

  assert.ok(game.execute({ op: 'test.start', id: 'vows-2' }).ok);
  assert.ok(game.execute({ op: 'game.settings', patch: { flatRooms: true } }).ok);
  let state = game.execute({ op: 'game.observe' }).data;
  assert.equal(state.camera.flatRoom, true);
  assert.equal(state.camera.orbit, false);
  assert.equal(game.execute({ op: 'game.camera', yaw: 0.7 }).ok, false);
  assert.ok(game.execute({ op: 'game.settings', patch: { flatRooms: false } }).ok);
  state = game.execute({ op: 'game.observe' }).data;
  assert.equal(state.camera.flatRoom, false);
  assert.equal(state.camera.orbit, true);
  assert.ok(game.execute({ op: 'game.camera', yaw: -1.1 }).ok);
  assert.equal(game.execute({ op: 'game.observe' }).data.camera.yaw, -1.1);
  assert.ok(game.execute({ op: 'game.level.exit' }).ok);
});

test('quest IDs survive editing and the chapter player restores the exact checkpoint', () => {
  const { direct } = require('../src/life/story');
  const edit = { op: 'quest.insert', id: 'roof', title: '屋檐', before: 'yard-1',
    steps: [['door', 'mirror', 2, '门', '下雨。'], ['sill', 'score', 3, '窗', '放晴。']] };
  const first = direct({ version: 1, edits: [edit] })[7].pages[0];
  assert.equal(first.id, 'roof-door');
  assert.deepEqual(first.quest, { id: 'roof', title: '屋檐', step: 1, count: 2 });
  assert.throws(() => direct({ version: 1, edits: [edit, edit] }), /Duplicate/);
  assert.throws(() => direct({ version: 1, edits: [{ ...edit, steps: [edit.steps[0], edit.steps[0]] }] }), /Duplicate/);
  const game = new Journey(true);
  game.execute({ op: 'game.step', frames: 9, input: { x: 1 } });
  const save = game.export();
  const rows = walk(game, 1, 'yard');
  assert.deepEqual(rows.map(r => r.id), chapters[7].pages.map(p => p.id));
  assert.deepEqual(game.export(), save);
  assert.throws(() => walk(game, 0, 'no-such-chapter'), /Unknown chapter/);
});

test('each score is logically determined and both mirror travellers can reach their doors together', () => {
  const game = new Journey(true);
  for (const mode of ['score', 'mirror']) for (let challenge = 1; challenge <= 8; challenge++) {
    for (const { id } of pages.slice(0, 5)) {
      const value = game.execute({ op: 'test.start', id, override: { mode, challenge } });
      assert.ok(value.ok);
      const observation = game.execute({ op: 'game.observe' }).data;
      const cmds = agent(observation);
      assert.ok(cmds.length > 0);
      if (mode === 'mirror') {
        game.execute(cmds[0]);
        game.execute({ op: 'game.step', frames: 1, input: { action: true } });
        assert.deepEqual(game.round.stage, observation.stage);
      } else {
        const first = cmds[0].input.tap;
        const pencil = { op: 'game.step', frames: 1, input: { tap: observation.map.width ** 2 } };
        game.execute(pencil);
        game.execute(cmds[0]);
        assert.equal(game.round.stage.panes[first], 2);
        game.execute(pencil);
      }
      for (const cmd of cmds) game.execute(cmd);
      assert.equal(game.fraction, 1);
    }
  }
});

test('weekly calendars have solutions for every chapter and difficulty and preserve valid undoable progress', () => {
  const { plan, agenda } = require('../src/life/calendar');
  const { level, Round, stageSchema } = require('../src/life/levels');
  for (let chapter = 0; chapter < chapters.length; chapter++) for (let challenge = 1; challenge <= 8; challenge++) {
    const base = pages.find(p => p.chapter === chapter);
    const map = level({ ...base, mode: 'calendar', challenge }, chapter * 71 + challenge * 113);
    const solution = plan(map.week);
    assert.ok(solution, `${base.id} rank ${challenge}`);
    const result = agenda(map.week, solution);
    assert.equal(result.complete, true, `${base.id} rank ${challenge}`);
    const round = new Round(map);
    for (const index of solution.slice(0, -1)) {
      round.step({ x: 0, y: 0, action: false, tap: index });
      stageSchema.parse(round.stage);
    }
    const copy = new Round(map);
    copy.stage = stageSchema.parse(JSON.parse(JSON.stringify(round.stage)));
    assert.deepEqual(copy.stage.shifts, solution.slice(0, -1));
    copy.step({ x: 0, y: 0, action: false, tap: solution[solution.length - 1] });
    assert.equal(agenda(map.week, copy.stage.shifts).complete, true, `${base.id} rank ${challenge}`);
    copy.step({ x: 0, y: 0, action: false, tap: solution[solution.length - 1] });
    assert.equal(agenda(map.week, copy.stage.shifts).complete, false);
  }
  const game = new Journey(true), before = game.export();
  assert.ok(game.execute({ op: 'test.start', id: pages[0].id, override: { mode: 'calendar', challenge: 6 } }).ok);
  const { agent } = require('../tools/life-agent.cjs');
  for (const cmd of agent(game.execute({ op: 'game.observe' }).data)) {
    if (cmd.op === 'game.step' && cmd.frames > 1) for (let i = 0; i < cmd.frames; i++)
      assert.ok(game.execute({ ...cmd, frames: 1 }).ok);
    else assert.ok(game.execute(cmd).ok);
    if (game.travelling) break;
  }
  assert.ok(game.execute({ op: 'test.end' }).ok);
  assert.deepEqual(game.export(), before);
});

test('the paper boat uses the visited weather, survives a menu pause and leaves the original save intact', () => {
  const game = new Journey(true);
  const call = cmd => {
    const result = game.execute(cmd);
    assert.ok(result.ok, result.error?.message);
    return result.data;
  };
  const original = game.export();
  call({ op: 'test.start', id: 'yard-drain' });
  const path = agent(call({ op: 'game.observe' }));
  for (const command of path) call(command);
  call({ op: 'game.step', frames: 94, input: {} });
  const state = call({ op: 'game.observe' });
  assert.equal(state.id, 'yard-album');
  const items = call({ op: 'game.memories' })[0].items;
  assert.deepEqual(items.map(i => i.name), ['红瓦', '半截粉笔', '落水管']);
  assert.equal(state.stage.rain, items.reduce((mask, item, i) => mask | item.weather << i, 0));
  call({ op: 'game.pause' });
  call({ op: 'game.resume' });
  for (const cmd of agent(state)) call(cmd);
  assert.equal(game.fraction, 1);
  call({ op: 'test.end' });
  assert.deepEqual(game.export(), original);
});

test('thread networks can be solved from visible ends at all eight ranks without touching anchors', () => {
  const game = new Journey(true);
  for (const { id } of pages.slice(0, 22)) for (let challenge = 1; challenge <= 8; challenge++) {
    assert.ok(game.execute({ op: 'test.start', id, override: { mode: 'loom', challenge } }).ok);
    const state = game.execute({ op: 'game.observe' }).data;
    const commands = agent(state);
    assert.ok(commands.length > 0);
    for (const cmd of commands) {
      assert.ok(!state.map.loom.fixed.includes(cmd.input.tap));
      assert.ok(game.execute(cmd).ok);
      if (game.travelling || game.phase === 'choice') break;
    }
    assert.equal(game.fraction, 1, `${id} at rank ${challenge}`);
  }
});

test('tide wheel stops at broken rails, keeps bridge motion across saves and requires every knot', () => {
  const game = new Journey(true);
  while (game.page.id !== 'thread-4') {
    game.skipCurrent();
    game.execute({ op: 'game.step', frames: transitionTicks });
  }
  const { wheel } = game.round.map;
  const step = input => game.execute({ op: 'game.step', frames: 1, input }).data.stage;
  assert.equal(step({ turn: Math.PI }).cell, 5);
  assert.equal(step({ action: true }).cell, 5);
  assert.equal(step({ turn: -2 * wheel.step }).cell, 3);
  assert.equal(step({ action: true }).cell, 15);
  const save = game.export();
  const restored = new Journey(true);
  restored.import(save);
  assert.deepEqual(restored.round.stage, game.round.stage);
  assert.ok(restored.round.stage.hop > 0);
  for (const invalid of [{ lit: 16 }, { cell: 48 }, { hop: -10 }]) {
    const corrupt = structuredClone(save);
    Object.assign(corrupt.slots['thread-4'].stage, invalid);
    assert.equal(restored.execute({ op: 'save.import', save: corrupt }).ok, false);
  }
  const legacy = structuredClone(save);
  legacy.revisions['thread-4'] = 'knot:3:0';
  legacy.slots['thread-4'].stage = { mode: 'knot', turn: 1, rings: 1, tension: 0.4 };
  const migrated = new Journey(true);
  migrated.import(legacy);
  assert.equal(migrated.page.id, 'thread-4');
  assert.equal(migrated.round.stage.cell, 0);
  assert.equal(migrated.phase, 'ready');
  assert.deepEqual(migrated.export().slots['thread-2'], save.slots['thread-2']);

  const commands = agent(restored.execute({ op: 'game.observe' }).data);
  for (const command of commands) {
    const result = restored.execute(command);
    assert.deepEqual(result, game.execute(command));
    if (result.data.stage.lit !== 15) assert.equal(result.data.transition, 0);
  }
  assert.equal(restored.round.stage.lit, 15);
  assert.equal(restored.round.stage.cell, wheel.exit);
  assert.deepEqual(restored.dimensionShift, { from: 2, to: 3, progress: 0 });
});

test('wheel drafts reject unreachable tracks and shared bridge landings; all ranks have a playable default', () => {
  const game = new Journey(true);
  const preview = wheel => game.execute({ op: 'test.start', id: 'thread-4', override: { wheel } });
  const authored = pages.find(p => p.id === 'thread-4').wheel;
  assert.equal(preview({ ...authored, bridges: [[], [], []] }).ok, false);
  assert.equal(preview({ ...authored, bridges: [[1], [1], [2]] }).ok, false);
  assert.equal(preview({ ...authored, exit: 1 }).ok, false);
  assert.equal(game.preview, false);
  for (let challenge = 1; challenge <= 8; challenge++) {
    assert.ok(game.execute({ op: 'test.start', id: 'thread-2', override: { mode: 'unwind', challenge } }).ok);
    for (const command of agent(game.execute({ op: 'game.observe' }).data)) assert.ok(game.execute(command).ok);
    assert.equal(game.fraction, 1, `rank ${challenge}`);
    assert.ok(game.travelling);
  }
});

test('a player using observations and ordinary input can reach the end, and reload previous choices', () => {
  const game = new Journey(true);
  const rows = walk(game, 1);
  assert.equal(rows.length, pages.length);
  assert.deepEqual(rows.map(r => r.id), pages.map(p => p.id));
  assert.equal(game.phase, 'ending');
  assert.equal(Object.keys(game.decisions).length, chapters.filter(c => c.choice).length);
  assert.equal(game.state().endingSkipped, false);
  const copy = new Journey(true);
  copy.import(game.export());
  assert.equal(copy.phase, 'ending');
  copy.restore('high-1', true);
  assert.match(copy.storyLine, /回了信/);
  assert.equal(copy.unlocked, pages.length - 1);
  assert.equal(copy.bookmark, 'echo-4');
  copy.import(copy.export());
  assert.ok(copy.execute({ op: 'save.return' }).ok);
  assert.deepEqual(copy.decisions, game.decisions);
  assert.equal(copy.phase, 'ending');
  assert.equal(copy.bookmark, undefined);
  const previous = game.export();
  const index = previous.order.indexOf('school-2');
  previous.order.splice(index, 1);
  delete previous.slots['school-2'];
  previous.current--;
  previous.unlocked--;
  copy.import(previous);
  assert.equal(copy.page.id, 'echo-4');
  copy.restore('school-2');
  assert.equal(copy.phase, 'ready');
  const corrupt = game.export();
  delete corrupt.slots['school-2'];
  assert.throws(() => copy.import(corrupt), /Missing/);
  assert.equal(copy.page.id, 'school-2');
});

test('active play includes long foreground thinking while excluding paused time', () => {
  let now = 1000;
  const game = new Journey(false, () => now);
  game.activity();
  now += 27000;
  game.pause(true);
  now += 123000;
  assert.equal(game.activeMs, 27000);
  const firstMeasure = game.execute({ op: 'game.pacing' }).data;
  assert.equal(firstMeasure.source, 'active-player-clock');
  assert.equal(firstMeasure.totalMs, 27000);
  assert.equal(firstMeasure.chapters.find(row => row.id === 'tide').activeMs, 27000);
  assert.equal(firstMeasure.pages.find(row => row.id === 'tide-1').activeMs, 27000);
  game.pause(false);
  now += 120000;
  game.persist();
  assert.equal(game.activeMs, 147000);
  assert.equal(game.execute({ op: 'game.pacing' }).data.pages.find(row => row.id === 'tide-1').activeMs, 147000);
  game.pause(true);
  now += 123000;
  assert.equal(game.activeMs, 147000);
  const copy = new Journey(false, () => now);
  const save = game.export();
  assert.equal(save.pageMs['tide-1'], 147000);
  const audit = auditPacing(save);
  assert.equal(audit.activeMs, 147000);
  assert.equal(audit.targetMs, targetMs);
  assert.equal(audit.measuredPages, 1);
  assert.equal(audit.measurementAvailable, true);
  assert.equal(audit.simulatedMsFromTicks, 0);
  copy.import(save);
  now += 60000;
  assert.equal(copy.activeMs, 147000);
  assert.equal(copy.elapsed, 0);
  assert.equal(copy.execute({ op: 'game.pacing' }).data.pages.find(row => row.id === 'tide-1').activeMs, 147000);
  const legacy = structuredClone(save);
  delete legacy.pageMs;
  copy.import(legacy);
  assert.equal(copy.execute({ op: 'game.pacing' }).data.pageDurationsAvailable, false);
});

test('pause, exact fixed-tick save/restore and preview isolation', () => {
  const game = new Journey(true);
  const commands = agent(game.execute({ op: 'game.observe' }).data);
  for (const cmd of commands) game.execute(cmd);
  assert.equal(game.state().stage.stars, 1);
  const save = game.export();
  game.pause(true);
  game.execute({ op: 'game.step', frames: 1000, input: { x: -1 } });
  assert.equal(game.round.tick, 215);
  const copy = new Journey(true);
  copy.import(save);
  game.pause(false);
  for (const cmd of agent(copy.execute({ op: 'game.observe' }).data)) {
    assert.deepEqual(game.execute(cmd), copy.execute(cmd));
  }
  const bad = structuredClone(save);
  bad.slots['tide-1'].stage.row = 20000;
  const prior = copy.state();
  assert.equal(copy.execute({ op: 'save.import', save: bad }).ok, false);
  assert.deepEqual(prior, copy.state());
  assert.equal(copy.execute({ op: 'save.load', id: 'work-1' }).ok, false);
  const live = new Journey(false);
  assert.equal(live.execute({ op: 'test.start', id: 'work-1' }).ok, false);
  assert.equal(live.execute({ op: 'game.step', frames: 50 }).ok, false);
  assert.equal(live.execute({ op: 'game.input', input: { x: Infinity } }).ok, false);
  assert.ok(game.execute({ op: 'test.start', id: 'work-1', override: { challenge: 2 } }).ok);
  assert.equal(game.page.challenge, 2);
  assert.equal(game.execute({ op: 'save.export' }).ok, false);
  assert.ok(game.execute({ op: 'test.end' }).ok);
  assert.equal(game.current, 0);
  assert.deepEqual(game.export(), copy.export());
});

test('skip advances through the standard transition, resumes a paused menu and rejects the ending', () => {
  const game = new Journey(true);
  game.execute({ op: 'game.pause' });
  const skipped = game.execute({ op: 'game.skip' });
  assert.ok(skipped.ok, skipped.error?.message);
  assert.equal(game.paused, false);
  assert.equal(game.travelling, true);
  game.execute({ op: 'game.step', frames: transitionTicks });
  assert.equal(game.page.id, 'tide-2');
  assert.equal(game.current, 1);

  const campaign = new Journey(true), visited = [];
  for (let i = 0; i < pages.length + 40 && campaign.phase !== 'ending'; i++) {
    visited.push(campaign.page.id);
    assert.ok(campaign.execute({ op: 'game.skip' }).ok);
    campaign.execute({ op: 'game.step', frames: transitionTicks });
  }
  assert.equal(campaign.phase, 'ending');
  assert.equal(new Set(visited).size, pages.length);
  assert.equal(Object.keys(campaign.decisions).length, chapters.filter(c => c.choice).length);
  const copy = new Journey(true);
  copy.import(campaign.export());
  assert.equal(copy.phase, 'ending');
  assert.equal(copy.state().endingSkipped, true);
  assert.ok(copy.available('tide-1'));
  copy.restart();
  copy.execute({ op: 'game.step', input: { tap: 4 }, frames: 1 });
  copy.skipCurrent();
  copy.execute({ op: 'game.step', frames: transitionTicks });
  copy.import(copy.export());
  assert.equal(copy.state().endingSkipped, true);
  assert.equal(copy.round.stage.at, 4);
  assert.equal(copy.round.tick, 1);
  assert.ok(Object.values(campaign.decisions).every(choice => choice === 0));

  const rejected = campaign.execute({ op: 'game.skip' });
  assert.equal(rejected.ok, false);
  assert.match(rejected.error.message, /No next story page/);
});

test('story dimensional passages expose eased transitions from a point to a tesseract', () => {
  const game = new Journey(true);
  const arrive = id => {
    for (let i = 0; game.page.id !== id && i < pages.length; i++) {
      assert.ok(game.execute({ op: 'game.skip' }).ok);
      assert.ok(game.execute({ op: 'game.step', frames: transitionTicks }).ok);
    }
    assert.equal(game.page.id, id);
  };
  for (const [id, from, to, next] of [
    ['tide-4', 1, 2, 'sea-1'],
    ['thread-4', 2, 3, 'birth-1'],
    ['stone-4', 3, 4, 'fold-inside']
  ]) {
    arrive(id);
    assert.ok(game.execute({ op: 'game.skip' }).ok);
    assert.deepEqual(game.state().dimensionShift, { from, to, progress: 0 });
    game.execute({ op: 'game.step', frames: transitionTicks / 2 });
    assert.equal(game.page.id, next);
    assert.deepEqual(game.state().dimensionShift, { from, to, progress: 0.5 });
    game.execute({ op: 'game.step', frames: transitionTicks / 2 });
    assert.equal(game.state().dimensionShift, undefined);
  }
});

test('room and ledger undo, circular input and campaign editing work through the player protocol', () => {
  const game = new Journey(true);
  const run = cmd => {
    const result = game.execute(cmd);
    assert.ok(result.ok, result.error?.message);
    return result.data;
  };
  const step = input => run({ op: 'game.step', input, frames: 1 });
  for (const id of ['vows-2', 'debt-1']) {
    const original = run({ op: 'test.start', id });
    const first = agent(run({ op: 'game.observe' }))[0];
    const next = run(first);
    assert.notDeepEqual(original.stage, next.stage);
    const undone = step({ action: true });
    if (id === 'vows-2') assert.deepEqual(original.stage, undone.stage);
    else assert.equal(undone.stage.allocations.length, 0);
  }
  run({ op: 'test.start', id: 'thread-2' });
  const { map } = run({ op: 'game.observe' });
  assert.equal(step({ turn: -map.turns[0], action: true }).stage.rings, 1);
  const { direct } = require('../src/life/story');
  const draft = require('./story-draft.json');
  assert.equal(direct(draft)[8].pages[2].id, 'school-letter');
  assert.throws(() => direct({ version: 1, edits: [draft.edits[1], draft.edits[1]] }), /Duplicate/);
});

test('tide collisions lead to a clean retry, not an invalid zero-health save', () => {
  const game = new Journey(true);
  game.execute({ op: 'game.step', frames: 1, input: { action: true } });
  for (let i = 0; i < 6500 && !game.travelling; i++) game.step();
  assert.equal(game.round.health, 0);
  assert.ok(game.export().slots['tide-1'].health > 0);
  while (game.travelling) game.step();
  assert.equal(game.phase, 'ready');
  assert.equal(game.round.health, 3);
  assert.equal(game.state().failures, 1);
});

test('a fatal hit at the last gate retries normally and advances exactly once with assistance', () => {
  for (const assist of [false, true]) for (const id of ['tide-1', 'tide-2', 'tide-3']) {
    const game = new Journey(true);
    game.selectLevel(id);
    game.configure({ assist });
    const r = game.round, s = r.stage;
    game.step({ x: 1, y: 0, action: false });
    r.health = 1;
    if (s.mode === 'ribbon') {
      r.tick = r.map.ribbon.duration - 1;
      s.x = 1;
      s.caught = 0;
    } else {
      s.row = r.map.course.rows.length - 1;
      r.tick = 214 + s.row * r.map.course.spacing;
      const gate = r.map.course.rows[s.row];
      if (s.mode === 'current') s.x = (gate.blocked[0] - 1) * 0.76;
      else s.phase = 1 - gate.phase;
    }
    game.step({ x: 0, y: 0, action: false });
    assert.equal(game.transition, transitionTicks, id);
    const before = game.current;
    game.execute({ op: 'game.step', frames: transitionTicks });
    assert.equal(game.current, before + Number(assist), id);
    assert.equal(game.state().failures, Number(!assist), id);
    assert.equal(game.phase, 'ready');
  }
});
