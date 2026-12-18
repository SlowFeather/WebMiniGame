const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const {
  AnimationSystem, Animator, Canvas2DRenderContext, Engine, GameObject, ParticleSystem,
  Renderer, RenderSystem, Script, ScriptSystem, ShapeRenderer, SpriteRenderer, TransformSystem, Vector2
} = require('../src/engine');
const { EventTiming } = require('../src/engine/core/EventSystem');

const engine = Engine.instance;
const queue = new Set();
global.requestAnimationFrame = fn => {
  queue.add(fn);
  return fn;
};
global.cancelAnimationFrame = fn => queue.delete(fn);
function tick() {
  assert.equal(queue.size, 1, 'one scheduled frame');
  const [callback] = queue;
  queue.clear();
  callback();
}

afterEach(() => {
  engine.clear();
  assert.equal(queue.size, 0);
  delete global.Image;
  delete global.document;
});

function setup() {
  const cleared = [], draws = [], clips = [];
  const canvas = { width: 800, height: 600 };
  const noop = () => {};
  const ctx = {
    canvas, save: noop, restore: noop, scale: noop, translate: noop, rotate: noop,
    beginPath: noop, rect: noop, strokeRect: noop, arc: noop,
    clearRect: (...rect) => cleared.push(rect),
    clip: () => clips.push(true),
    fillRect: () => draws.push(ctx.fillStyle),
    fill: () => draws.push(ctx.fillStyle),
    drawImage: () => draws.push('sprite')
  };
  const renderer = new RenderSystem(new Canvas2DRenderContext(ctx));
  engine.registerSystem('RenderSystem', renderer);
  return { renderer, cleared, draws, clips, canvas };
}

function square(x, y, color = 'red', size = 20) {
  const obj = new GameObject();
  obj.transform.setPosition(x, y);
  const shape = obj.addComponent(ShapeRenderer);
  shape.width = shape.height = size;
  shape.fillColor = color;
  return shape;
}

test('static scenes sleep, coalesce mutations and stop after the last object disappears', () => {
  const { renderer, cleared, draws } = setup();
  const item = square(40, 80);
  engine.start();
  assert.equal(engine.getDebugInfo().sleeping, true);
  assert.equal(queue.size, 0);
  assert.deepEqual(cleared, [[0, 0, 800, 600]]);
  item.fillColor = 'red';
  item.gameObject.transform.position.x = 40;
  assert.equal(queue.size, 0);
  item.fillColor = 'blue';
  item.fillColor = 'lime';
  tick();
  assert.deepEqual(draws, ['red', 'lime']);
  assert.deepEqual(cleared[1], [29, 69, 22, 22]);
  item.visible = false;
  tick();
  item.visible = true;
  tick();
  item.enabled = false;
  tick();
  item.setEnabled(true);
  tick();
  item.gameObject.destroy();
  tick();
  assert.equal(renderer.getRenderStats().drawnRenderers, 0);
  assert.equal(cleared.length, 7);
  assert.equal(queue.size, 0);
});

test('two distant dirty boxes clip once, restore lower layers and exclude other cells', () => {
  const { cleared, draws, clips, renderer } = setup();
  const top = square(50, 90, 'top');
  square(400, 90, 'unrelated');
  const base = square(50, 90, 'base');
  base.layer = -1;
  const far = square(750, 90, 'far');
  square(-100, 300, 'culled');
  engine.start();
  assert.deepEqual(draws, ['base', 'top', 'unrelated', 'far']);
  draws.length = 0;
  top.gameObject.transform.position.set(750, 90);
  top.sortingOrder = 2;
  tick();
  assert.deepEqual(cleared.slice(1), [[39, 79, 22, 22], [739, 79, 22, 22]]);
  assert.deepEqual(draws, ['base', 'far', 'top']);
  assert.equal(clips.length, 1);
  assert.equal(renderer.getRenderStats().redrawnPixels, 968);
  far.gameObject.transform.position.x = -500;
  tick();
  far.gameObject.transform.position.x = -400;
  tick();
  assert.equal(renderer.getRenderStats().redrawnPixels, 0);
  assert.equal(renderer.getRenderStats().skippedFrames, 1);
});

test('nested transforms invalidate mirrored, rotated and scaled stroke bounds', () => {
  const { renderer, draws } = setup();
  const parent = new GameObject();
  const child = square(20, 0);
  child.strokeWidth = 4;
  child.gameObject.parent = parent;
  const transform = child.gameObject.transform;
  parent.transform.position = new Vector2(300, 200);
  parent.transform.scale.set(-2, 3);
  transform.rotation = 45;
  engine.start();
  const bounds = child.getWorldBounds();
  assert.ok(bounds.width > 67 && bounds.height > 101);
  const p = new Vector2(4, 5);
  assert.ok(Vector2.distance(transform.worldToLocal(transform.localToWorld(p)), p) < 1e-10);
  parent.transform.rotation = 180;
  tick();
  assert.equal(renderer.getRenderStats().dirtyRegions, 2);
  assert.equal(draws.length, 2);
  parent.setActive(false);
  tick();
  assert.equal(engine.getActiveComponentCount('Renderer'), 0);
  child.gameObject.parent = null;
  tick();
  assert.equal(engine.getActiveComponentCount('Renderer'), 1);
  assert.throws(() => { parent.parent = parent; }, /Circular/);
});

test('forced redraw, large coverage, camera and size changes rebuild the grid', () => {
  const { renderer, canvas } = setup();
  const item = square(400, 300, 'large', 700);
  engine.start();
  item.fillColor = 'green';
  tick();
  assert.equal(renderer.getRenderStats().fullRedraws, 2);
  renderer.setCamera(1800, 1500, 2);
  tick();
  assert.equal(renderer.getRenderStats().drawnRenderers, 0);
  assert.deepEqual(renderer.screenToWorld(400, 300), { x: 1800, y: 1500 });
  canvas.width = 1200;
  engine.requestFrame();
  tick();
  assert.equal(renderer.getRenderStats().redrawnPixels, 720000);
  engine.forceRender();
  assert.equal(renderer.getRenderStats().fullRedraws, 5);
  assert.equal(queue.size, 0);
});

test('custom script updates while static renderers skip CPU work; markDirty wakes one', () => {
  const { renderer } = setup();
  let checks = 0, started = 0, destroyed = 0;
  class Custom extends Renderer {
    getTypeName() { return 'Custom'; }
    getLocalBounds() { checks++; return { x: 0, y: 0, width: 8, height: 8 }; }
    render() {}
  }
  class Runner extends Script {
    getTypeName() { return 'Runner'; }
    start() { started++; }
    update() {}
    onDestroy() { destroyed++; }
  }
  const obj = new GameObject();
  const item = obj.addComponent(Custom);
  const runner = obj.addComponent(Runner);
  engine.registerSystem('Scripts', new ScriptSystem());
  engine.start();
  tick();
  tick();
  assert.equal(started, 1);
  assert.equal(checks, 1);
  assert.equal(renderer.getRenderStats().skippedFrames, 2);
  runner.enabled = false;
  tick();
  assert.equal(queue.size, 0);
  item.markDirty();
  tick();
  assert.equal(checks, 2);
  engine.clear();
  assert.equal(destroyed, 1);
});

test('async texture arrival and removal wake an otherwise idle sprite', async () => {
  global.Image = class {
    width = 24;
    height = 16;
    set src(_) { queueMicrotask(() => this.onload()); }
  };
  const { draws, cleared } = setup();
  const obj = new GameObject();
  obj.transform.setPosition(100, 200);
  obj.addComponent(SpriteRenderer).spriteId = 'ship';
  engine.start();
  assert.equal(draws.length, 0);
  await engine.resourceManager.loadImage('ship', 'mock');
  tick();
  assert.deepEqual(draws, ['sprite']);
  engine.resourceManager.remove('ship');
  tick();
  assert.deepEqual(cleared.slice(1), [[87, 191, 26, 18], [87, 191, 26, 18]]);
});

test('particle-only scenes restore the final particle without a full redraw', () => {
  const { renderer, draws } = setup();
  const obj = new GameObject();
  obj.transform.setPosition(120, 100);
  const ps = obj.addComponent(ParticleSystem);
  ps.startSpeed = 0;
  ps.update(0.1);
  ps.emissionRate = 0;
  engine.start();
  assert.equal(draws.length, 1);
  ps.update(3);
  tick();
  assert.equal(renderer.getRenderStats().fullRedraws, 1);
  assert.equal(renderer.getRenderStats().drawnRenderers, 0);
  assert.equal(renderer.getRenderStats().redrawnPixels, 144);
});

test('motion, playback, visibility and deferred events wake and release the loop', () => {
  const listeners = new Map();
  global.document = {
    hidden: false,
    addEventListener: (key, fn) => listeners.set(key, fn),
    removeEventListener: key => listeners.delete(key)
  };
  setup();
  engine.registerSystem('Transform', new TransformSystem());
  engine.registerSystem('Animation', new AnimationSystem());
  const obj = square(50, 60).gameObject;
  const animator = obj.addComponent(Animator);
  animator.addClip({ name: 'walk', duration: 2, loop: true, frames: [] });
  engine.start();
  assert.equal(queue.size, 0);
  obj.transform.velocity.x = 50;
  tick();
  assert.equal(queue.size, 1);
  document.hidden = true;
  listeners.get('visibilitychange')();
  assert.equal(queue.size, 0);
  obj.transform.velocity.x = 0;
  assert.equal(queue.size, 0);
  document.hidden = false;
  listeners.get('visibilitychange')();
  tick();
  assert.equal(queue.size, 0);
  animator.play('walk');
  tick();
  assert.equal(queue.size, 1);
  animator.pause();
  tick();
  assert.equal(queue.size, 0);
  let delivered = 0;
  engine.eventSystem.once('wake', () => delivered++, { timing: EventTiming.END_FRAME });
  engine.eventSystem.emit('wake');
  tick();
  assert.equal(delivered, 1);
  assert.equal(queue.size, 0);
  engine.stop();
  assert.equal(listeners.size, 0);
});
