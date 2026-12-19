import { Color, PCFShadowMap, Vector3 } from 'three/webgpu';
import { Engine } from '../../core/Engine';
import { Physics3D } from '../Physics3D';
import { RenderSystem3D } from '../RenderSystem3D';
import { ChunkSystem3D } from '../Spatial3D';
import {
  applyEdit, Command, describeCommands, objectsSchema, parseCommand, Reply, SceneChunk, SceneFile,
  SceneObject, sceneSchema, validateObjects, validateScene, ViewportOptions
} from './commands';
import { assetPath, Instance, Prefabs, prepare } from './objects';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T>(data: T): T => structuredClone(data);
const empty: SceneFile = {
  version: 1, name: 'Untitled', settings: {}, objects: [], chunks: [],
  camera: { position: [6, 5, 8], target: [0, 0, 0] }
};

export class SceneRuntime {
  readonly chunks: ChunkSystem3D;
  private instances = new Map<string, Instance>();
  private doc = empty;
  private undo: SceneFile[] = [];
  private redo: SceneFile[] = [];
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private viewport?: (options: ViewportOptions) => unknown;
  private disposed = false;
  private current: string | null = null;
  private mode: 'edit' | 'playing' | 'paused' = 'edit';
  private constructor(readonly view: RenderSystem3D, readonly physics: Physics3D, private prefabs: Prefabs) {
    this.chunks = new ChunkSystem3D(view.camera, view.invalidate);
  }

  private register() {
    const engine = Engine.instance;
    engine.registerSystem('Physics3D', this.physics);
    engine.registerSystem('Chunks3D', this.chunks);
    engine.eventSystem.on('engine:clear', () => {
      this.disposed = true;
      this.instances.clear();
      this.listeners.clear();
    });
  }

  static async create(view: RenderSystem3D, file: SceneFile = empty, prefabs: Prefabs = {}) {
    const doc = sceneSchema.parse(file);
    validateScene(doc, Object.keys(prefabs));
    if (Engine.instance.getSystem('Physics3D')) throw new Error('A scene is already registered');
    const physics = await Physics3D.create();
    const runtime = new SceneRuntime(view, physics, prefabs);
    try {
      await runtime.commit(doc, true);
      runtime.register();
    } catch (error) {
      runtime.chunks.onDestroy();
      for (const instance of runtime.instances.values()) runtime.unmount(instance);
      physics.onDestroy();
      throw error;
    }
    return runtime;
  }

  get selected() { return this.current; }
  get state() { return this.mode; }
  get canUndo() { return !!this.undo.length; }
  get canRedo() { return !!this.redo.length; }
  export() { return clone(this.doc); }
  getNode(id: string) { return this.instances.get(id)?.node; }
  connectViewport(callback: (options: ViewportOptions) => unknown) {
    this.viewport = callback;
    return () => { this.viewport = undefined; };
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private notify() {
    for (const fn of this.listeners) fn();
  }
  inspect(id: string) {
    const item = this.get(id);
    const { position, rotation, scale } = item.node.group;
    return {
      id, spec: clone(item.spec), position: position.toArray(), rotation: [rotation.x, rotation.y, rotation.z],
      scale: scale.toArray(), active: item.node.gameObject.isActiveInHierarchy(),
      lod: item.lod?.getCurrentLevel() ?? null, physics: this.physics.inspect(id),
      animation: item.model?.inspect() ?? null
    };
  }
  private get(id: string) {
    const entry = this.instances.get(id);
    if (!entry) throw new Error(`Unknown object: ${id}`);
    return entry;
  }

  private async stage(objects: SceneObject[], prefix = '', signal?: AbortSignal) {
    const staged: Instance[] = [];
    try {
      for (const spec of objects) {
        if (signal?.aborted || this.disposed) throw new Error('Load cancelled');
        staged.push(await prepare(this.view, this.prefabs, spec, prefix));
      }
      if (this.disposed) throw new Error('Runtime disposed');
      return staged;
    } catch (error) {
      for (const item of staged) item.dispose();
      throw error;
    }
  }

  private mount(staged: Instance[], prefix = '') {
    for (const item of staged) this.instances.set(item.id, item);
    for (const { id, spec, node, model, animate } of staged) {
      if (spec.parent) node.gameObject.parent = this.get(prefix + spec.parent).node.gameObject;
      node.gameObject.setActive(spec.active ?? true);
      if (spec.body) this.physics.add(id, node, spec.body);
      if (model && animate && this.mode === 'playing') model.resume();
    }
    this.view.invalidate();
  }

  private unmount(item: Instance) {
    if (this.instances.get(item.id) !== item) return;
    this.instances.delete(item.id);
    this.physics.remove(item.id);
    item.dispose();
  }

  private registerChunk(chunk: SceneChunk) {
    const prefix = `${chunk.id}/`;
    this.chunks.add({
      ...chunk,
      load: async signal => {
        let objects = chunk.objects;
        if (!objects) {
          const response = await fetch(assetPath(chunk.source!), { signal, redirect: 'error' });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          objects = objectsSchema.parse(await response.json());
          validateObjects(objects, Object.keys(this.prefabs));
        }
        const staged = await this.stage(objects, prefix, signal);
        return {
          mount: () => this.mount(staged, prefix),
          dispose: () => {
            for (const item of staged) {
              if (this.instances.get(item.id) === item) this.unmount(item);
              else item.dispose();
            }
          }
        };
      }
    });
  }

  private async commit(next: SceneFile, reset = false) {
    validateScene(next, Object.keys(this.prefabs));
    const changed = next.objects.filter(item => reset || !same(item, this.instances.get(item.id)?.spec));
    const staged = await this.stage(changed);
    const keep = new Map(next.objects.map(item => [item.id, item]));
    const replaced = new Set(changed.map(item => item.id));
    const oldChunks = new Map(this.doc.chunks.map(c => [c.id, c]));
    const nextChunks = new Map(next.chunks.map(c => [c.id, c]));
    if (reset) {
      this.mode = 'edit';
      this.physics.setPlaying(false);
      this.physics.resetClock();
    }
    for (const [id, part] of oldChunks) if (reset || !same(part, nextChunks.get(id))) this.chunks.remove(id);
    // Detach surviving children before GameObject.destroy recursively removes an old parent.
    for (const item of this.doc.objects) {
      if (item.parent && (replaced.has(item.parent) || !keep.has(item.parent) || replaced.has(item.id)))
        this.get(item.id).node.gameObject.parent = null;
    }
    for (const { id } of this.doc.objects) if (replaced.has(id) || !keep.has(id)) this.unmount(this.get(id));
    this.mount(staged);
    for (const item of next.objects) {
      if (item.parent && replaced.has(item.parent))
        this.get(item.id).node.gameObject.parent = this.get(item.parent).node.gameObject;
    }
    for (const part of next.chunks) if (reset || !same(oldChunks.get(part.id), part)) this.registerChunk(part);
    if (this.doc === empty || !same(this.doc.camera, next.camera)) {
      const camera = this.view.camera;
      camera.position.set(...next.camera.position);
      camera.fov = next.camera.fov ?? 45;
      camera.lookAt(new Vector3(...next.camera.target));
      camera.updateProjectionMatrix();
    }
    if (reset || !same(this.doc.settings, next.settings)) {
      const { background, fps, quality, gravity } = next.settings;
      this.view.scene.background = new Color(background ?? '#b8d5ec');
      Engine.instance.setTargetFPS(fps ?? 60);
      this.view.setQuality(quality ?? 'auto');
      this.physics.setGravity(gravity ?? [0, -9.81, 0]);
    }
    const shadows = this.view.renderer.shadowMap;
    if (shadows) {
      shadows.enabled = next.objects.some(o => o.light?.type === 'sun' && o.light.shadow);
      shadows.type = PCFShadowMap;
    }
    if (this.current && !keep.has(this.current)) this.current = null;
    this.doc = next;
    this.view.invalidate();
  }

  private playback(playing: boolean) {
    this.mode = playing ? 'playing' : 'paused';
    this.physics.setPlaying(playing);
    for (const item of this.instances.values()) {
      if (playing && item.animate) item.model?.resume();
      else item.model?.pause();
    }
  }

  /** Queue commands across asynchronous asset loads. A batch is one validated history entry. */
  execute(input: unknown): Promise<Reply> {
    let command: Command;
    try { command = parseCommand(input); }
    catch (error) {
      return Promise.resolve({ ok: false, error: { code: 'invalid', message: String(error) } });
    }
    const task = this.queue.then(async (): Promise<Reply> => {
      try {
        if (this.disposed) throw new Error('Runtime disposed');
        const data = await this.dispatch(command);
        return { ok: true, data };
      } catch (error) {
        return { ok: false, error: { code: error instanceof RangeError ? 'conflict' : 'runtime',
          message: error instanceof Error ? error.message : String(error) } };
      }
    });
    this.queue = task;
    return task;
  }

  private async dispatch(cmd: Command): Promise<unknown> {
    switch (cmd.op) {
      case 'capabilities': return {
        ...describeCommands(),
        prefabs: Object.keys(this.prefabs),
        viewport: !!this.viewport,
        renderer: this.view.capabilities(),
        features: {
          physics3d: 'rapier3d',
          skeletalAnimation: true,
          lod: true,
          streamedChunks: true,
          nprMaterials: true,
          pbrMaterials: true,
          sleepingRenderLoop: true
        },
        limits: { objects: 5000, chunks: 1000, batchCommands: 256 }
      };
      case 'camera.inspect': {
        const camera = this.view.camera;
        return { position: camera.position.toArray(), direction: camera.getWorldDirection(new Vector3()).toArray(),
          fov: camera.fov, aspect: camera.aspect, authored: clone(this.doc.camera) };
      }
      case 'editor.viewport':
        if (!this.viewport) throw new Error('No editor viewport connected');
        return this.viewport(cmd.options);
      case 'engine.stats': return { ...Engine.instance.getDebugInfo(), simulation: this.mode,
        selected: this.current, canUndo: this.canUndo, canRedo: this.canRedo };
      case 'engine.render': Engine.instance.forceRender(); return this.view.getRenderStats();
      case 'scene.export': return this.export();
      case 'scene.validate': validateScene(cmd.scene, Object.keys(this.prefabs)); return true;
      case 'object.list': return Array.from(this.instances.keys());
      case 'object.inspect': return this.inspect(cmd.id);
      case 'chunk.list': return this.chunks.status();
      case 'chunk.retry': this.chunks.retry(cmd.id); break;
      case 'editor.select':
        if (cmd.id) this.get(cmd.id);
        this.current = cmd.id;
        break;
      case 'physics.status': return this.physics.stats();
      case 'physics.raycast': return this.physics.raycast(cmd.origin, cmd.direction, cmd.distance);
      case 'physics.apply': this.physics.apply(cmd.id, cmd.mode, cmd.value); break;
      case 'simulation.play': this.playback(true); break;
      case 'simulation.pause': this.playback(false); break;
      case 'simulation.reset': await this.commit(this.doc, true); break;
      case 'simulation.step': {
        this.playback(false);
        for (let i = 0; i < (cmd.frames ?? 1); i++) {
          this.physics.step();
          for (const item of this.instances.values()) {
            if (!item.animate || !item.model || !item.node.gameObject.isActiveInHierarchy()) continue;
            item.model.update(this.physics.fixedStep);
          }
        }
        break;
      }
      case 'animation.play': case 'animation.pause': case 'animation.resume':
      case 'animation.seek': case 'animation.pose': {
        const item = this.get(cmd.id);
        const model = item.model;
        if (!model) throw new Error(`No model on ${cmd.id}`);
        if (cmd.op === 'animation.play') model.play(cmd.clip, cmd.repeat, cmd.fade, cmd.speed);
        if (cmd.op === 'animation.pause') model.pause();
        if (cmd.op === 'animation.resume') model.resume();
        if (cmd.op === 'animation.seek') model.seek(cmd.seconds);
        if (cmd.op === 'animation.pose') model.pose(cmd.bone, cmd.rotation);
        if (cmd.op !== 'animation.seek') item.animate = model.enabled;
        break;
      }
      default: {
        if (this.mode !== 'edit' && cmd.op !== 'scene.import') throw new RangeError('Reset simulation before editing');
        if (cmd.op === 'history.undo' || cmd.op === 'history.redo') {
          const [from, to] = cmd.op === 'history.undo' ? [this.undo, this.redo] : [this.redo, this.undo];
          if (!from.length) throw new RangeError('History is empty');
          const previous = this.doc;
          await this.commit(from[from.length - 1]);
          from.pop();
          to.push(previous);
        } else {
          const previous = this.doc;
          const next = cmd.op === 'scene.import' ? cmd.scene : this.export();
          if (cmd.op !== 'scene.import') for (const change of cmd.op === 'batch' ? cmd.commands : [cmd]) applyEdit(next, change);
          if (next.objects.length > 5000 || next.chunks.length > 1000) throw new RangeError('Scene limit exceeded');
          await this.commit(next, cmd.op === 'scene.import');
          this.undo.push(previous);
          if (this.undo.length > 50) this.undo.shift();
          this.redo.length = 0;
        }
      }
    }
    this.notify();
    return { state: this.mode, selected: this.current };
  }
}
