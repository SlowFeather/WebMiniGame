const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const T = require('three/webgpu');
const { GameObject, Engine, ScriptSystem } = require('../src/engine');
const { Node3D, RenderSystem3D } = require('../src/engine/3d');
const { Physics3D, SceneRuntime, Model3D, ChunkSystem3D, createLOD } = require('../src/engine/3d/scene');
const { banner, prefabs, gardenScene } = require('../src/example/garden');

const engine = Engine.instance;
const later = () => new Promise(resolve => setImmediate(resolve));
afterEach(() => {
  engine.clear();
  assert.equal(engine.getAllGameObjects().length, 0);
});
function view() {
  const v = new RenderSystem3D({
    render(scene, camera) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      scene.traverse(o => { if (o.isLOD) o.update(camera); });
    },
    setDrawingBufferSize() {}, dispose() {}, info: { render: {} }
  }, { canvas: { clientWidth: 800, clientHeight: 600 } });
  engine.registerSystem('Script', new ScriptSystem());
  engine.registerSystem('Render3D', v);
  return v;
}
async function send(runtime, cmd) {
  const reply = await runtime.execute(cmd);
  assert.ok(reply.ok, JSON.stringify(reply.error));
  return reply.data;
}

test('fixed ticks, pre-step queries, sensors, settling, wake-up and activity use real WASM bodies', async () => {
  const physics = await Physics3D.create();
  engine.registerSystem('Physics3D', physics);
  const floor = new GameObject().addComponent(Node3D).setPosition(0, -0.5, 0).setScale(10, 1, 10);
  const ball = new GameObject().addComponent(Node3D).setPosition(0, 4, 0);
  const trigger = new GameObject().addComponent(Node3D).setPosition(0, 2, 0);
  physics.add('floor', floor, { type: 'fixed', shape: 'box' });
  physics.add('ball', ball, { type: 'dynamic', shape: 'sphere', ccd: true });
  physics.add('trigger', trigger, { type: 'fixed', shape: 'box', sensor: true });
  assert.equal(physics.raycast([0, 8, 0], [0, -5, 0], 10).distance, 3.5);
  assert.equal(physics.raycast([50, 8, 0], [0, -1, 0], 10), null);
  assert.equal(physics.needsNextFrame(), false);
  physics.setPlaying(true);
  physics.update(1 / 120);
  assert.equal(physics.stats().ticks, 0);
  physics.update(1 / 120);
  assert.equal(physics.stats().ticks, 1);
  physics.update(5);
  assert.equal(physics.stats().ticks, 7);
  for (let i = 0; i < 600 && physics.needsNextFrame(); i++) physics.update(1 / 60);
  assert.ok(physics.inspect('ball').sleeping);
  assert.ok(Math.abs(ball.group.position.y - 0.5) < 0.02);
  assert.deepEqual(physics.stats().events.filter(e => e.sensor).map(e => e.started), [true, false]);
  assert.ok(physics.stats().events.some(e => !e.sensor && e.started));
  assert.equal(physics.needsNextFrame(), false);
  physics.apply('ball', 'impulse', [0, 4, 0]);
  assert.ok(physics.needsNextFrame());
  physics.step();
  assert.ok(ball.group.position.y > 0.53);
  ball.gameObject.setActive(false);
  physics.update(1 / 60);
  assert.equal(physics.inspect('ball').enabled, false);
  ball.gameObject.destroy();
  physics.update(0);
  assert.equal(physics.inspect('ball'), null);
});

test('skinned vertices follow their bones, crossfade, seek, pause and release their skeleton', () => {
  view();
  const obj = new GameObject();
  obj.addComponent(Node3D);
  const model = obj.addComponent(Model3D);
  const asset = banner();
  model.adopt(asset);
  const mesh = asset.scene.children.find(item => item.isSkinnedMesh);
  const tip = () => {
    asset.scene.updateMatrixWorld();
    return mesh.getVertexPosition(mesh.geometry.attributes.position.count - 1, new T.Vector3());
  };
  const base = tip();
  model.play('Breeze');
  model.update(0.5);
  assert.ok(tip().distanceTo(base) > 0.1);
  model.play('Gust', true, 0.25, 2);
  model.update(0.15);
  assert.equal(model.inspect().clip, 'Gust');
  assert.equal(model.inspect().time, 0.3);
  model.seek(0.5);
  assert.equal(model.inspect().time, 0.5);
  model.pose('Fold', [1, 0, 0]);
  assert.equal(model.enabled, false);
  assert.equal(model.inspect().bones[1].rotation[0], 1);
  model.resume();
  assert.ok(model.enabled);
  const skeleton = mesh.skeleton;
  skeleton.computeBoneTexture();
  obj.destroy();
  assert.equal(skeleton.boneTexture, null);
});

test('LOD uses world distance and hysteresis on return', () => {
  const camera = new T.PerspectiveCamera();
  const levels = [0, 10, 30].map(distance => ({ distance, object: new T.Group() }));
  const lod = createLOD(levels, 0.2, camera);
  const parent = new T.Group();
  parent.position.z = 4;
  parent.add(lod);
  parent.updateMatrixWorld();
  function at(z) {
    camera.position.z = z;
    camera.updateMatrixWorld();
    lod.update(camera);
    assert.equal(levels.filter(l => l.object.visible).length, 1);
    return lod.getCurrentLevel();
  }
  assert.deepEqual([at(13), at(14), at(13), at(11), at(40)], [0, 1, 1, 0, 2]);
  lod.update(new T.OrthographicCamera());
  assert.equal(lod.getCurrentLevel(), 2, 'shadow pass must preserve the main camera LOD');
  assert.throws(() => createLOD(levels.reverse()));
});

test('out-of-order chunk loads cannot resurrect stale objects and failed loads can retry', async () => {
  const camera = new T.PerspectiveCamera();
  const stream = new ChunkSystem3D(camera, () => {});
  const requests = [], mounted = [], disposed = [];
  stream.add({ id: 'a', radius: 5, margin: 2, center: [0, 0, 0],
    load: signal => new Promise((resolve, reject) => requests.push({ signal, resolve, reject })) });
  const content = i => ({ mount() { mounted.push(i); }, dispose() { disposed.push(i); } });
  function at(x) { camera.position.x = x; stream.update(); }
  at(0);
  at(6);
  assert.equal(requests[0].signal.aborted, false);
  at(8);
  assert.equal(requests[0].signal.aborted, true);
  at(0);
  requests[1].resolve(content(1));
  requests[0].resolve(content(0));
  await later();
  assert.deepEqual(mounted, [1]);
  assert.deepEqual(disposed, [0]);
  at(9);
  assert.deepEqual(disposed, [0, 1]);
  at(0);
  requests[2].reject(new Error('offline'));
  await later();
  assert.equal(stream.status()[0].state, 'failed');
  stream.retry('a');
  at(0);
  requests[3].resolve(content(3));
  await later();
  assert.equal(stream.status()[0].state, 'ready');
  stream.onDestroy();
  assert.deepEqual(disposed, [0, 1, 3]);
});

test('JSON commands enforce referential integrity, transactional asset staging and one undo per batch', async () => {
  const runtime = await SceneRuntime.create(view(), undefined, prefabs);
  const capabilities = await send(runtime, { op: 'capabilities' });
  assert.ok(capabilities.commands.includes('simulation.step'));
  assert.ok(JSON.stringify(capabilities.schema).includes('animation.pose'));
  assert.equal(capabilities.renderer.backend, 'webgl2');
  assert.equal(capabilities.renderer.requestedBackend, 'auto');
  assert.equal(capabilities.renderer.fallback, false);
  assert.equal(capabilities.renderer.webgl2.active, true);
  assert.equal(capabilities.features.streamedChunks, true);
  assert.equal(capabilities.features.skeletalAnimation, true);
  assert.deepEqual(capabilities.limits, { objects: 5000, chunks: 1000, batchCommands: 256 });
  const create = object => ({ op: 'object.create', object });
  const parent = create({ id: 'root', kind: 'group' });
  const child = create({ id: 'child', parent: 'root', kind: 'box' });
  await send(runtime, { op: 'batch', commands: [child, parent] });
  const saved = runtime.export();
  const bad = [
    { op: 'object.update', id: 'root', patch: { parent: 'child' } },
    { op: 'object.update', id: 'child', patch: { rotation: [0, NaN, 3] } },
    create({ id: 'asset', kind: 'model', source: 'https://bad.example/file.glb' }),
    { op: 'batch', commands: [create({ id: 'other', kind: 'box' }),
      create({ id: 'bad', kind: 'prefab', prefab: 'banner', animation: { clip: 'missing' } })] },
    { op: 'batch', commands: [parent, child] },
    { op: 'object.delete', id: 'root', script: 'unsupported' }
  ];
  for (const cmd of bad) {
    assert.equal((await runtime.execute(cmd)).ok, false);
    assert.deepEqual(runtime.export(), saved);
    assert.equal(engine.getAllGameObjects().length, 2);
  }
  await send(runtime, { op: 'history.undo' });
  assert.equal(engine.getAllGameObjects().length, 0);
  await send(runtime, { op: 'history.redo' });
  const original = runtime.getNode('child');
  await send(runtime, { op: 'object.update', id: 'root', patch: { position: [4, 0, 0] } });
  engine.forceRender();
  assert.equal(original, runtime.getNode('child'));
  assert.equal(original.group.getWorldPosition(new T.Vector3()).x, 4);
  await send(runtime, { op: 'object.delete', id: 'root' });
  assert.equal(engine.getAllGameObjects().length, 0);
});

test('failed initial asset staging allows a clean retry and imported commands cannot alias stored data', async () => {
  const v = view();
  const bad = { ...gardenScene, objects: [{ kind: 'prefab', id: 'bad', prefab: 'banner', animation: { clip: 99 } }] };
  await assert.rejects(SceneRuntime.create(v, bad, prefabs), /Unknown animation/);
  assert.equal(engine.getSystem('Physics3D'), undefined);
  assert.equal(engine.getAllGameObjects().length, 0);
  const runtime = await SceneRuntime.create(v);
  const object = { kind: 'box', id: 'crate', material: { color: '#ffeeda', roughness: 0.2 } };
  await send(runtime, { op: 'object.create', object });
  object.material.color = '#000000';
  await send(runtime, { op: 'object.update', id: 'crate', patch: { material: { shading: 'npr' } } });
  assert.deepEqual(runtime.inspect('crate').spec.material, { color: '#ffeeda', roughness: 0.2, shading: 'npr' });
});

test('scene stepping is isolated from authoring, reset restores poses, and chunks unload on camera changes', async () => {
  const runtime = await SceneRuntime.create(view(), gardenScene, prefabs);
  runtime.chunks.update();
  await later();
  assert.equal(runtime.chunks.status().filter(c => c.state === 'ready').length, 2);
  assert.ok(runtime.getNode('west-path/lamp-0'));
  const before = runtime.export();
  await send(runtime, { op: 'simulation.step', frames: 20 });
  assert.ok(runtime.inspect('orb').position[1] < 1.3);
  assert.ok(runtime.inspect('flag').animation.time > 0.3);
  assert.deepEqual(runtime.export(), before);
  assert.equal((await runtime.execute({ op: 'object.delete', id: 'orb' })).ok, false);
  await send(runtime, { op: 'simulation.reset' });
  assert.equal(runtime.inspect('orb').position[1], 1.5);
  assert.equal(runtime.inspect('flag').animation.time, 0);
  runtime.chunks.update();
  await later();
  await send(runtime, { op: 'camera.set', camera: { position: [0, 0, 60], target: [0, 0, 0] } });
  runtime.chunks.update();
  engine.forceRender();
  assert.equal(runtime.getNode('west-path/lamp-0'), undefined);
  assert.equal(runtime.inspect('orb').lod, 2);
  assert.equal(engine.getAllGameObjects().length, before.objects.length);
});
