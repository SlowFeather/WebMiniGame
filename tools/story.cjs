#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { z } = require('zod');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const file = path.resolve(__dirname, '../src/life/director.json');

function run() {
  const { values } = parseArgs({ options: {
    op: { type: 'string', default: 'check' }, file: { type: 'string' },
    'max-routes': { type: 'string', default: '256' }, write: { type: 'boolean' }
  } });
  const before = fs.readFileSync(file, 'utf8');
  if (values.op === 'export') return JSON.parse(before);
  if (!['check', 'schema', 'list'].includes(values.op)) throw Error('Expected schema, export, list or check');
  const proposed = values.file ? JSON.parse(fs.readFileSync(values.file === '-' ? 0 : values.file, 'utf8')) : JSON.parse(before);
  // A draft is visible only to this process. Run the real game from the first page before replacing the file.
  require(file);
  require.cache[file].exports = proposed;
  const { pages, chapters, directorSchema } = require('../src/life/story');
  if (values.op === 'schema') return z.toJSONSchema(directorSchema);
  if (values.op === 'list') return chapters;
  const { Journey } = require('../src/life/journey');
  const { walk } = require('./life-agent.cjs');
  const choices = chapters.filter(chapter => chapter.choice).map(chapter => chapter.id);
  const pathsExpected = 2 ** choices.length;
  const maxRoutes = Number(values['max-routes']);
  if (!Number.isSafeInteger(maxRoutes) || maxRoutes < 1) throw Error('--max-routes must be a positive integer');
  if (pathsExpected > maxRoutes)
    throw Error(`${pathsExpected} choice routes exceed --max-routes ${maxRoutes}`);
  const branches = pages.filter(page => page.alternate);
  const branchVariants = new Set();
  const summaries = [];
  for (let route = 0; route < pathsExpected; route++) {
    const decisions = Object.fromEntries(choices.map((id, bit) => [id, Math.floor(route / 2 ** bit) % 2]));
    const game = new Journey(true);
    const rows = walk(game, decisions);
    const byId = new Map(rows.map(row => [row.id, row]));
    for (let i = 1; i < rows.length; i++) {
      if (rows[i - 1].mode === rows[i].mode)
        throw Error(`Repeated adjacent mode ${rows[i].mode}: ${rows[i - 1].id} -> ${rows[i].id} on route ${route}`);
    }
    for (const page of branches) {
      const option = decisions[page.alternate.chapter] ?? 0;
      const expectedMode = option ? page.alternate.mode : page.mode;
      if (byId.get(page.id)?.mode !== expectedMode)
        throw Error(`Incorrect branch ${page.id} for ${page.alternate.chapter}=${option}`);
      branchVariants.add(`${page.id}:${option}`);
    }
    if (game.phase !== 'ending' || rows.length !== pages.length) throw Error(`Incomplete route ${route}`);
    const reload = new Journey(true);
    reload.import(game.export());
    if (reload.phase !== 'ending') throw Error(`Route ${route} did not survive save restore`);
    summaries.push({
      inputs: rows.reduce((sum, row) => sum + row.moves, 0),
      simulatedSeconds: game.elapsed / 60
    });
  }
  if (branchVariants.size !== branches.length * 2) throw Error('Incomplete branch variant coverage');
  if (values.write) {
    if (!values.file) throw Error('Supply --file path.json or --file - with --write');
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(proposed, null, 2) + '\n', { flag: 'wx' });
    try {
      if (before !== fs.readFileSync(file, 'utf8')) throw Error('Concurrent story edit');
      fs.renameSync(temp, file);
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
  }
  const inputs = summaries.map(route => route.inputs);
  const simulatedSeconds = summaries.map(route => route.simulatedSeconds);
  return {
    chapters: chapters.length, pages: pages.length, written: !!values.write,
    pathsChecked: pathsExpected, choices, quests: pages.filter(p => p.quest?.step === 1).length,
    branches: branches.length, branchVariantsChecked: branchVariants.size,
    averageInputs: Math.round(inputs.reduce((sum, value) => sum + value, 0) / pathsExpected),
    averageSimulatedSeconds: Math.round(simulatedSeconds.reduce((sum, value) => sum + value, 0) / pathsExpected * 100) / 100,
    minInputs: Math.min(...inputs), maxInputs: Math.max(...inputs)
  };
}
try { console.log(JSON.stringify({ ok: true, data: run() })); }
catch (e) { console.log(JSON.stringify({ ok: false, error: e instanceof z.ZodError ? e.issues : e.message })); process.exitCode = 1; }
