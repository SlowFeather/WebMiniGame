#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { z } = require('zod');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const file = path.resolve(__dirname, '../src/life/director.json');

function run() {
  const { values } = parseArgs({ options: {
    op: { type: 'string', default: 'check' }, file: { type: 'string' }, write: { type: 'boolean' }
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
  const game = new Journey(true);
  const rows = walk(game);
  const reload = new Journey(true);
  reload.import(game.export());
  if (reload.phase !== 'ending' || rows.length !== pages.length) throw Error('Incomplete playthrough');
  const second = new Journey(true);
  const alternate = walk(second, 1);
  reload.import(second.export());
  if (reload.phase !== 'ending' || alternate.length !== pages.length) throw Error('Incomplete alternate playthrough');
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
  return { chapters: chapters.length, pages: rows.length, written: !!values.write, pathsChecked: 2,
    quests: pages.filter(p => p.quest?.step === 1).length, branches: pages.filter(p => p.alternate).length,
    inputs: rows.reduce((sum, r) => sum + r.moves, 0), simulatedSeconds: game.elapsed / 60 };
}
try { console.log(JSON.stringify({ ok: true, data: run() })); }
catch (e) { console.log(JSON.stringify({ ok: false, error: e instanceof z.ZodError ? e.issues : e.message })); process.exitCode = 1; }
