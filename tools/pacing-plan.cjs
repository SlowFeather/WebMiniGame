#!/usr/bin/env node
require('ts-node').register({ transpileOnly: true,
  compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const { chapters, pages } = require('../src/life/story');
const { expectedPacing } = require('../src/life/pacing');
process.stdout.write(JSON.stringify({ ok: true, data: expectedPacing(chapters, pages) }) + '\n');
