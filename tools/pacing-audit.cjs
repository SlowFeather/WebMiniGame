const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ transpileOnly: true,
  compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const { Journey } = require('../src/life/journey');

const targetMs = 22 * 60 * 60 * 1000;

function auditPacing(input) {
  const game = new Journey(false);
  game.import(input);
  const pacing = game.pacing();
  const state = game.state();
  const activeMs = pacing.totalMs;
  const measuredPages = pacing.pages.filter(page => page.activeMs > 0).length;
  const measurementAvailable = typeof input.activeMs === 'number' && Object.keys(input.pageMs ?? {}).length > 0;
  return {
    targetHours: 22,
    targetMs,
    activeMs,
    activeHours: Math.round(activeMs / 36000) / 100,
    remainingMs: Math.max(0, targetMs - activeMs),
    targetPercent: measurementAvailable ? Math.min(100, Math.round(activeMs * 10000 / targetMs) / 100) : null,
    measurementAvailable,
    measuredPages,
    totalPages: pacing.pages.length,
    simulatedMsFromTicks: input.elapsed * 1000 / 60,
    campaignComplete: state.phase === 'ending',
    chapters: pacing.chapters
  };
}

if (require.main === module) {
  try {
    const filename = process.argv[2];
    if (!filename) throw Error('用法: npm run -s pace:audit -- <aftertide-save.json>');
    const save = JSON.parse(fs.readFileSync(path.resolve(filename), 'utf8'));
    process.stdout.write(JSON.stringify({ ok: true, data: auditPacing(save) }) + '\n');
  } catch (error) {
    process.stderr.write(JSON.stringify({ ok: false, error: error.message }) + '\n');
    process.exitCode = 1;
  }
}

module.exports = { auditPacing, targetMs };
