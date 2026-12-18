const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const T = require('three/webgpu');
const { Engine, GameObject, ScriptSystem } = require('../src/engine');
const { Node3D, RenderSystem3D, createSurface } = require('../src/engine/3d');
const { Resolution } = require('../src/engine/3d/Resolution');
const { Model3D } = require('../src/engine/3d/Model3D');

const engine = Engine.instance;
const queue = new Set();
global.requestAnimationFrame = fn => {
  queue.add(fn);
  return fn;
};
global.cancelAnimationFrame = fn => queue.delete(fn);
function tick(timestamp) {
  assert.equal(queue.size, 1);
  const [callback] = queue;
  queue.clear();
  callback(timestamp);
}
afterEach(() => {
  engine.clear();
  engine.setTargetFPS(120);
  assert.equal(queue.size, 0);
});

function setup() {
  const canvas = { clientWidth: 1000, clientHeight: 500 };
  const gpu = {
    coordinateSystem: T.WebGPUCoordinateSystem,
    info: { render: { drawCalls: 3, triangles: 12 } },
    setDrawingBufferSize(w, h, ratio) { this.size = [w, h, ratio]; },
    render(scene) { scene.updateMatrixWorld(); },
    dispose() { this.disposed = true; }
  };
  const view = new RenderSystem3D(gpu, { canvas });
  engine.registerSystem('Script', new ScriptSystem());
  engine.registerSystem('Render3D', view);
  return { view, gpu };
}

test('3D hierarchy tracks reparenting, activity and deletion, and sleeps after rendering', () => {
  const { view, gpu } = setup();
  assert.deepEqual(gpu.size, [1000, 500, 1]);
  assert.equal(view.camera.aspect, 2);
  const a = new GameObject('A').addComponent(Node3D).setPosition(2, 0, 0);
  const b = new GameObject('B').addComponent(Node3D).setScale(2);
  const child = new GameObject('child').addComponent(Node3D).setPosition(1, 2, 3);
  child.gameObject.parent = a.gameObject;
  engine.start();
  assert.deepEqual(child.group.getWorldPosition(new T.Vector3()).toArray(), [3, 2, 3]);
  child.setPosition(1, 2, 3);
  assert.equal(queue.size, 0);
  child.gameObject.transform.position.x++;
  tick();
  assert.equal(view.getRenderStats().renderedFrames, 1, '2D movement must not redraw 3D');
  let detached = 0;
  a.group.addEventListener('removed', () => detached++);
  child.gameObject.parent = b.gameObject;
  tick();
  assert.equal(detached, 0);
  assert.deepEqual(child.group.getWorldPosition(new T.Vector3()).toArray(), [2, 4, 6]);
  b.gameObject.setActive(false);
  tick();
  assert.equal(child.group.parent, null);
  b.gameObject.setActive(true);
  tick();
  assert.equal(child.group.parent, b.group);
  child.enabled = false;
  tick();
  assert.equal(child.group.parent, null);
  b.gameObject.destroy();
  a.gameObject.destroy();
  tick();
  assert.equal(view.scene.children.length, 0);
  assert.equal(queue.size, 0);
  assert.equal(view.getRenderStats().renderedFrames, 6);
  engine.requestFrame();
  tick();
  assert.equal(view.getRenderStats().skippedFrames, 2);
  engine.forceRender();
  assert.equal(engine.getDebugInfo().renderStats.renderedFrames, 7);
});

test('3D surface ramps are shared and renderer-owned resources are disposed exactly once', () => {
  const { view, gpu } = setup();
  const a = createSurface(view, 'npr', { color: '#ff0000' });
  const b = createSurface(view, 'npr');
  const c = createSurface(view, 'pbr', { metalness: 0.75, roughness: 0.4 });
  assert.equal(a.gradientMap, b.gradientMap);
  assert.equal(c.metalness, 0.75);
  assert.equal(c.roughness, 0.4);
  let disposed = 0;
  for (const item of [a, b, c, a.gradientMap]) item.addEventListener('dispose', () => disposed++);
  view.own(a);
  engine.clear();
  view.onDestroy();
  assert.equal(disposed, 4);
  assert.equal(gpu.disposed, true);
});

test('adaptive resolution observes frame budget, lower bound, recovery and fixed profiles', () => {
  const budget = new Resolution('auto');
  const ratio = () => budget.ratio(400, 800, 3);
  assert.equal(ratio(), 1.75);
  for (let i = 0; i < 44; i++) budget.sample(1 / 20, 60);
  assert.equal(ratio(), 1.75);
  for (let i = 0; i < 300; i++) budget.sample(1 / 20, 60);
  assert.equal(ratio(), 1.75 * 0.6);
  for (let i = 0; i < 500; i++) budget.sample(1 / 60, 60);
  assert.equal(ratio(), 1.75);
  assert.equal(new Resolution('eco').ratio(400, 800, 3), 1);
  assert.equal(new Resolution('high').ratio(400, 800, 3), 2);
  assert.ok(budget.ratio(3840, 2160, 2) ** 2 * 3840 * 2160 <= 2400001);
});

test('frame cap skips early callbacks, not the first frame after waking', () => {
  const { view } = setup();
  assert.throws(() => engine.setTargetFPS(0), RangeError);
  engine.setTargetFPS(30);
  const unsubscribe = engine.eventSystem.on('engine:update', view.invalidate);
  engine.start();
  tick(100);
  const previous = view.getRenderStats().renderedFrames;
  tick(116.67);
  assert.equal(view.getRenderStats().renderedFrames, previous);
  unsubscribe();
  tick(133.33);
  assert.equal(view.getRenderStats().renderedFrames, previous + 1);
  assert.equal(queue.size, 0);
  view.invalidate();
  tick(140);
  assert.equal(view.getRenderStats().renderedFrames, previous + 2);
});

// Tiny, self-contained animated glTF 2.0 binary with one translation channel.
function animatedGLB() {
  const binary = Buffer.from(new Float32Array([0, 1, 0, 0, 0, 4, 0, 0]).buffer);
  const json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'moving' }],
    buffers: [{ byteLength: binary.length }],
    bufferViews: [{ buffer: 0, byteLength: 8 }, { buffer: 0, byteOffset: 8, byteLength: 24 }],
    accessors: [
      { bufferView: 0, componentType: 5126, type: 'SCALAR', count: 2, min: [0], max: [1] },
      { bufferView: 1, componentType: 5126, type: 'VEC3', count: 2 }
    ],
    animations: [{ name: 'move', samplers: [{ input: 0, output: 1 }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }]
  });
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const header = new Uint32Array([0x46546c67, 2, 28 + text.length + binary.length, text.length, 0x4e4f534a]);
  const chunk = new Uint32Array([binary.length, 0x004e4942]);
  const glb = Buffer.concat([Buffer.from(header.buffer), text, Buffer.from(chunk.buffer), binary]);
  return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
}

test('GLB load wakes a sleeping view, plays once and rejects a stale load after destruction', async () => {
  setup();
  const obj = new GameObject();
  const node = obj.addComponent(Node3D);
  const model = obj.addComponent(Model3D);
  engine.start();
  assert.equal(queue.size, 0);
  const asset = await model.load(animatedGLB());
  tick();
  assert.equal(asset.scene.parent, node.group);
  assert.throws(() => model.play('missing'), RangeError);
  model.play('move', false);
  model.update(0.5);
  assert.equal(asset.scene.children[0].position.x, 2);
  model.update(0.5);
  tick();
  assert.equal(model.enabled, false);
  assert.equal(queue.size, 0);
  const stale = model.load(animatedGLB());
  obj.destroy();
  await assert.rejects(stale, { name: 'AbortError' });
  assert.equal(asset.scene.parent, null);
});
