#!/usr/bin/env node
// One private browser and one command queue per invocation, no debug server on the player's device.
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { parseArgs, isDeepStrictEqual } = require('node:util');
const { createInterface } = require('node:readline');
const { once } = require('node:events');
const { chromium } = require('playwright-core');
const { z } = require('zod');

const output = path.resolve(__dirname, '../output/playwright');
const dist = path.resolve(__dirname, '../dist');
const name = z.string().regex(/^[A-Za-z0-9_-]{1,90}$/);
const coord = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);
const actions = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('cli.schema') }),
  z.strictObject({ op: z.literal('cli.reload') }),
  z.strictObject({ op: z.literal('cli.capture'), name }),
  z.strictObject({ op: z.literal('cli.play'), pages: z.int().min(1).max(100).default(1),
    choice: z.union([z.literal(0), z.literal(1)]).default(0),
    decisions: z.record(z.string().min(1), z.union([z.literal(0), z.literal(1)])).optional(),
    limit: z.int().min(1).max(100000).default(20000) }),
  z.strictObject({ op: z.literal('cli.pixels') }),
  z.strictObject({ op: z.literal('cli.idle'), ms: z.int().min(100).max(5000).default(350) }),
  z.strictObject({ op: z.literal('cli.export'), name }),
  z.strictObject({ op: z.literal('cli.import'), name }),
  z.strictObject({ op: z.literal('cli.tap'), at: coord }),
  z.strictObject({ op: z.literal('cli.tapCell'), cell: z.int().min(0).max(2500) }),
  z.strictObject({ op: z.literal('cli.swipe'), from: coord, to: coord, steps: z.int().min(1).max(100).optional() }),
  z.strictObject({ op: z.literal('cli.key'), key: z.string().min(1).max(40), action: z.enum(['press', 'down', 'up']).optional() }),
  z.strictObject({ op: z.literal('cli.wait'), ms: z.int().min(0).max(30000) }),
  z.strictObject({ op: z.literal('cli.waitFor'), path: z.string().min(1).max(512),
    value: z.union([z.string(), z.boolean(), z.number()]), timeout: z.int().min(100).max(30000).default(5000) }),
  z.strictObject({ op: z.literal('cli.assert'), path: z.string().max(512),
    compare: z.enum(['eq', 'gt', 'lt', 'gte', 'lte', 'includes']).optional(), value: z.json() })
]);
const print = data => console.log(JSON.stringify(data));
const failure = (message, code = 'cli') => ({ ok: false, error: { code, message } });
const unwrap = e => e instanceof z.ZodError ? e.issues[0].message : e.message;
const options = {
  file: { type: 'string' }, op: { type: 'string' }, url: { type: 'string' },
  size: { type: 'string', default: '1280x800' }, touch: { type: 'boolean' },
  webgl2: { type: 'boolean' }, backend: { type: 'string' },
  realtime: { type: 'boolean' }, help: { type: 'boolean' }
};

async function serve(server, target) {
  await fs.access(path.join(dist, `${target}.html`)).catch(() => { throw Error('Run npm run build first'); });
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.glb': 'model/gltf-binary',
    '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
  server.on('request', async (req, res) => {
    try {
      const uri = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      const file = path.resolve(dist, `.${uri}`);
      if (!file.startsWith(dist + path.sep) || req.method !== 'GET') throw Error();
      const bytes = await fs.readFile(file);
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' });
      res.end(bytes);
    } catch { res.writeHead(404); res.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}/`;
}

function assertLast(last, cmd) {
  let actual = last;
  for (const key of cmd.path ? cmd.path.split('.') : []) {
    if (actual == null || !Object.hasOwn(actual, key)) throw Error(`Missing ${cmd.path}`);
    actual = actual[key];
  }
  const { value, compare = 'eq' } = cmd;
  const numeric = typeof actual === 'number' && typeof value === 'number';
  const ok = compare === 'eq' ? isDeepStrictEqual(actual, value) :
    compare === 'includes' ? (Array.isArray(actual) || typeof actual === 'string') && actual.includes(value) :
    numeric && ({ gt: actual > value, gte: actual >= value, lt: actual < value, lte: actual <= value })[compare];
  if (!ok) throw Error(`${cmd.path} expected ${compare} ${JSON.stringify(value)}, got ${JSON.stringify(actual)}`);
  return { path: cmd.path, actual };
}

async function run() {
  const { values, positionals } = parseArgs({ options, allowPositionals: true });
  const [target = 'life'] = positionals;
  if (values.help) {
    console.log('npm run -s ai -- [editor|life] [--file script.json | --op capabilities] [--url http://127.0.0.1:8084/] [--size 390x844] [--touch] [--backend auto|webgpu|webgl2] [--webgl2] [--realtime]\nDefault input: one JSON command per line on stdin. Commands: cli.schema, capabilities.');
    return;
  }
  if (!['editor', 'life'].includes(target) || positionals.length > 1 || (values.file && values.op)) throw Error('Invalid arguments. See --help');
  if (values.op === 'cli.schema') { print({ ok: true, data: z.toJSONSchema(actions, { io: 'input' }) }); return; }
  const [width, height] = z.tuple([z.int().min(240).max(4096), z.int().min(240).max(4096)])
    .parse(values.size.split('x').map(Number));
  const script = values.file ? z.array(z.json()).min(1).parse(JSON.parse(await fs.readFile(values.file, 'utf8'))) :
    values.op ? [{ op: values.op }] : null;
  const server = http.createServer();
  let browser;
  try {
    const url = new URL(`${target}.html`, values.url || await serve(server, target));
    if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      throw Error('The driver accepts local servers only');
    if (values.webgl2 && values.backend && values.backend !== 'webgl2')
      throw Error('--webgl2 conflicts with --backend');
    if (values.backend) url.searchParams.set('backend', z.enum(['auto', 'webgpu', 'webgl2']).parse(values.backend));
    else if (values.webgl2) url.searchParams.set('backend', 'webgl2');
    if (!values.realtime) url.searchParams.set('driver', '1');
    browser = await chromium.launch({ channel: process.env.WMG_BROWSER || undefined, headless: true });
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: !!values.touch });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    const ready = () => page.waitForFunction(() => !!window.GameAI, undefined, { timeout: 20000 });
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await ready();
    const xy = ([x, y]) => [x * (width - 1), y * (height - 1)];
    const send = cmd => page.evaluate(c => window.GameAI.execute(c), cmd);
    async function play(cmd) {
      if (target !== 'life' || values.realtime) throw Error('Automatic play requires the life driver');
      if (!require.extensions['.ts'])
        require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
      const { agent } = require('./life-agent.cjs');
      const solver = await import('miaoda-game-sokoban-core');
      const call = async input => {
        const result = await send(input);
        if (!result.ok) throw Error(result.error.message);
        return result.data;
      };
      const story = await call({ op: 'game.story' });
      const chapterByPage = new Map(story.flatMap(chapter => chapter.pages.map(page => [page.id, chapter.id])));
      const choiceChapters = new Set(story.filter(chapter => chapter.choice).map(chapter => chapter.id));
      for (const chapter of Object.keys(cmd.decisions ?? {})) {
        if (!choiceChapters.has(chapter)) throw Error(`Unknown choice chapter ${chapter}`);
      }
      const cleared = [];
      const selectedDecisions = {};
      let state = await call({ op: 'game.observe' }), moves = 0;
      if (state.paused || state.transition) throw Error('Resume and finish transitions before playing');
      while (cleared.length < cmd.pages && state.phase !== 'ending') {
        const { id, failures } = state;
        while (!state.transition && state.phase !== 'choice') {
          const commands = agent(state, solver);
          if (!commands.length) throw Error(`Empty input sequence in ${id}`);
          for (const step of commands) {
            if (++moves > cmd.limit) throw Error(`Input limit exceeded in ${id}`);
            state = await call(step);
            if (state.transition || state.phase === 'choice') break;
          }
          if (!state.transition && state.phase !== 'choice') state = await call({ op: 'game.observe' });
        }
        if (state.phase === 'choice') {
          const chapter = chapterByPage.get(state.id);
          const option = cmd.decisions?.[chapter] ?? cmd.choice;
          selectedDecisions[chapter] = option;
          state = await call({ op: 'game.choose', option });
        }
        await call({ op: 'game.step', frames: state.transition, input: {} });
        state = await call({ op: 'game.observe' });
        if (state.failures !== failures || state.id === id && state.phase !== 'ending') throw Error(`Failed ${id}`);
        cleared.push(id);
      }
      return { cleared, moves, id: state.id, phase: state.phase, backend: state.stats.backend,
        decisions: selectedDecisions };
    }
    const cdp = values.touch && await page.context().newCDPSession(page);
    let last, pixels;
    async function perform(input) {
      if (!input || typeof input.op !== 'string') throw Error('Expected an object with op');
      if (!input.op.startsWith('cli.')) return send(input);
      const cmd = actions.parse(input);
      let data = null;
      switch (cmd.op) {
        case 'cli.schema': data = z.toJSONSchema(actions, { io: 'input' }); break;
        case 'cli.play': data = await play(cmd); break;
        case 'cli.assert': data = assertLast(last, cmd); break;
        case 'cli.reload': pixels = undefined; await page.reload(); await ready(); break;
        case 'cli.pixels': {
          if (target !== 'life' || values.realtime) throw Error('Pixel probes require the life driver');
          const sample = await page.evaluate(() => window.GameAI.pixels());
          const colors = new Set(sample.rgb);
          let changed = 0;
          if (pixels) for (let i = 0; i < sample.rgb.length; i++) {
            const a = sample.rgb[i], b = pixels[i];
            if (Math.abs((a >> 16) - (b >> 16)) + Math.abs((a >> 8 & 255) - (b >> 8 & 255)) +
                Math.abs((a & 255) - (b & 255)) > 30) changed++;
          }
          data = { canvas: sample.canvas, colors: colors.size, changed: pixels ? changed : null, samples: sample.rgb.length };
          pixels = sample.rgb;
          break;
        }
        case 'cli.idle': {
          if (target !== 'life') throw Error('Idle probes require life');
          const inspect = async () => (await send({ op: 'game.observe' })).data.stats;
          await page.waitForFunction(async () => (await window.GameAI.execute({ op: 'game.observe' })).data.stats.sleeping,
            undefined, { timeout: 3000 });
          const before = await inspect();
          await page.waitForTimeout(cmd.ms);
          const after = await inspect();
          data = { sleeping: after.sleeping, frames: after.frames - before.frames,
            draws: (after.render?.renderedFrames ?? 0) - (before.render?.renderedFrames ?? 0), backend: after.backend };
          break;
        }
        case 'cli.key': await page.keyboard[cmd.action ?? 'press'](cmd.key); break;
        case 'cli.tapCell': case 'cli.tap': {
          let at = cmd.at;
          if (cmd.op === 'cli.tapCell') {
            if (target !== 'life') throw Error('Projected cells require life');
            const observation = await send({ op: 'game.observe' });
            const tile = observation.data?.stats.render?.projection?.tiles.find(t => t.cell === cmd.cell);
            if (!tile) throw Error(`Cell ${cmd.cell} has no 3D projection`);
            at = coord.parse([tile.x, tile.y]);
            data = { cell: cmd.cell, at };
          }
          if (values.touch) await page.touchscreen.tap(...xy(at));
          else await page.mouse.click(...xy(at));
          break;
        }
        case 'cli.swipe': {
          const [x, y] = xy(cmd.from), [u, v] = xy(cmd.to), steps = cmd.steps ?? 10;
          if (cdp) {
            const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
            await touch('touchStart', [{ x, y }]);
            for (let i = 1; i <= steps; i++) await touch('touchMove', [{ x: x + (u - x) * i / steps, y: y + (v - y) * i / steps }]);
            await touch('touchEnd', []);
          } else {
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(u, v, { steps });
            await page.mouse.up();
          }
          break;
        }
        case 'cli.wait': await page.waitForTimeout(cmd.ms); break;
        case 'cli.waitFor': {
          if (target !== 'life') throw Error('Observation waits require life');
          const handle = await page.waitForFunction(async ({ path, value }) => {
            const result = await window.GameAI.execute({ op: 'game.observe' });
            let actual = result.data;
            for (const key of path.split('.')) {
              if (actual == null || !Object.hasOwn(actual, key)) return false;
              actual = actual[key];
            }
            return actual === value;
          }, cmd, { polling: 75, timeout: cmd.timeout });
          await handle.dispose();
          data = { path: cmd.path, actual: cmd.value };
          break;
        }
        case 'cli.capture': {
          await fs.mkdir(output, { recursive: true });
          const file = path.join(output, `${cmd.name}.png`);
          await page.screenshot({ path: file });
          data = { file, width, height };
          break;
        }
        case 'cli.import': case 'cli.export': {
          const file = path.join(output, `${cmd.name}.json`);
          const field = target === 'editor' ? 'scene' : 'save';
          if (cmd.op === 'cli.import') return send({ op: `${field}.import`, [field]: JSON.parse(await fs.readFile(file, 'utf8')) });
          const result = await send({ op: `${field}.export` });
          if (!result.ok) return result;
          await fs.mkdir(output, { recursive: true });
          await fs.writeFile(file, JSON.stringify(result.data, null, 2));
          data = { file };
          break;
        }
      }
      return { ok: true, data };
    }
    async function handle(input) {
      let result;
      try {
        result = await perform(input);
        if (errors.length) result = failure(errors.splice(0).join('; '), 'browser');
      } catch (e) { result = failure(unwrap(e)); }
      if (result.ok && input.op !== 'cli.assert') last = result.data;
      if (!result.ok) process.exitCode = 1;
      print(result);
      return result.ok;
    }
    if (script) {
      for (const cmd of script) if (!await handle(cmd)) break;
    } else {
      for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
        if (!line.trim()) continue;
        try { await handle(JSON.parse(line)); }
        catch (e) { print(failure(unwrap(e))); process.exitCode = 1; }
      }
    }
    if (errors.length) throw Error(errors.join('; '));
  } finally {
    await browser?.close();
    if (server.listening) server.close();
  }
}
run().catch(e => { print(failure(unwrap(e))); process.exitCode = 1; });
