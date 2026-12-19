import { Object3D, PerspectiveCamera, Scene, WebGPUCoordinateSystem, WebGPURenderer } from 'three/webgpu';
import { ComponentSystem } from '../core/ComponentSystem';
import { Engine } from '../core/Engine';
import { Node3D } from './Node3D';
import { Quality, Resolution } from './Resolution';

export type Backend = 'auto' | 'webgl2' | 'webgpu';

export interface ViewOptions {
  canvas: HTMLCanvasElement;
  backend?: Backend;
  quality?: Quality;
  antialias?: boolean;
  camera?: PerspectiveCamera;
  onError?: (error: Error) => void;
}

export class RenderSystem3D extends ComponentSystem<Node3D> {
  readonly updateWhenEmpty = true;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly backend: 'webgpu' | 'webgl2';
  readonly requestedBackend: Backend;
  private resolution: Resolution;
  private observer?: ResizeObserver;
  private dirty = true;
  private hierarchyChanged = true;
  private snapshot: Node3D[] = [];
  private resources = new Set<{ dispose(): void }>();
  private disposed = false;
  private failed = false;
  private width = 0;
  private height = 0;
  private ratio = 0;
  private renderedFrames = 0;
  private skippedFrames = 0;
  private consecutive = false;

  static async create(options: ViewOptions): Promise<RenderSystem3D> {
    const renderer = new WebGPURenderer({
      canvas: options.canvas, alpha: false,
      antialias: options.antialias ?? options.quality !== 'eco',
      forceWebGL: options.backend === 'webgl2' ||
        (options.backend !== 'webgpu' && (typeof navigator === 'undefined' || !('gpu' in navigator)))
    });
    // Three also retries with WebGL 2 if requesting the adapter/device fails.
    await renderer.init();
    return new RenderSystem3D(renderer, options);
  }

  constructor(readonly renderer: WebGPURenderer, private options: ViewOptions) {
    super();
    this.backend = renderer.coordinateSystem === WebGPUCoordinateSystem ? 'webgpu' : 'webgl2';
    this.requestedBackend = options.backend ?? 'auto';
    this.resolution = new Resolution(options.quality ?? 'auto');
    this.camera = options.camera ?? new PerspectiveCamera(45, 1, 0.1, 500);
    if (!options.camera) this.camera.position.z = 5;
    renderer.onDeviceLost = info => this.fail(new Error(`${info.api}: ${info.message}`));
    renderer.onError = (info: string | { api: string; message: string }) =>
      this.fail(new Error(typeof info === 'string' ? info : `${info.api}: ${info.message}`));
  }

  getComponentTypes(): string[] { return ['Node3D']; }
  getPriority(): number { return 1000; }
  needsNextFrame(): boolean { return this.dirty && !this.failed && !this.disposed; }

  onInit(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.resize);
      this.observer.observe(this.options.canvas);
    }
    if (typeof window !== 'undefined') window.addEventListener('resize', this.resize);
    this.resize();
  }

  /** Register shared geometries, textures, materials or controls for disposal once at engine.clear(). */
  own<T extends { dispose(): void }>(resource: T): T {
    this.resources.add(resource);
    return resource;
  }

  /** Release an exclusively owned resource when its scene object is unloaded. */
  release(resource: { dispose(): void }): void {
    if (this.resources.delete(resource)) resource.dispose();
  }

  setQuality(quality: Quality): void {
    this.resolution = new Resolution(quality);
    this.resize();
  }

  private resize = (): void => {
    const { clientWidth: w, clientHeight: h } = this.options.canvas;
    if (!w || !h || this.disposed || this.failed) return;
    const ratio = this.resolution.ratio(w, h, globalThis.devicePixelRatio || 1);
    if (w === this.width && h === this.height && this.ratio === ratio) return;
    this.width = w;
    this.height = h;
    this.ratio = ratio;
    this.renderer.setDrawingBufferSize(w, h, ratio);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  };

  invalidateHierarchy(): void {
    this.hierarchyChanged = true;
    this.invalidate();
  }

  invalidate = (): void => {
    if (this.disposed || this.failed) return;
    this.dirty = true;
    Engine.instance.requestFrame();
  };

  private syncHierarchy(nodes: Node3D[]): void {
    const active = new Set(nodes);
    for (const node of this.snapshot) {
      if (!active.has(node)) node.group.removeFromParent();
    }
    // Detach only changed links before attaching any: a parent and child may have swapped in one tick.
    const moves = new Map<Node3D, Object3D>();
    for (const node of nodes) {
      let root: Object3D = this.scene;
      for (let parent = node.gameObject.parent; parent; parent = parent.parent) {
        const ancestor = parent.getComponent(Node3D);
        if (ancestor && active.has(ancestor)) {
          root = ancestor.group;
          break;
        }
      }
      if (node.group.parent !== root) {
        node.group.removeFromParent();
        moves.set(node, root);
      }
    }
    for (const [node, root] of moves) root.add(node.group);
    this.snapshot = nodes;
    this.hierarchyChanged = false;
  }

  update(deltaTime: number, nodes: Node3D[]): void {
    if (this.disposed || this.failed) return;
    if (!this.dirty && !this.hierarchyChanged && this.snapshot === nodes) {
      this.skippedFrames++;
      this.consecutive = false;
      this.resolution.resetSamples();
      return;
    }
    if (this.consecutive && this.resolution.sample(deltaTime, Engine.instance.getTargetFPS())) this.resize();
    this.renderNow(nodes);
    this.consecutive = true;
  }

  renderNow(nodes: Node3D[]): void {
    if (this.disposed || this.failed) return;
    if (this.hierarchyChanged || this.snapshot !== nodes) this.syncHierarchy(nodes);
    this.dirty = false;
    try {
      this.renderer.render(this.scene, this.camera);
      this.renderedFrames++;
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)));
    } finally {
      // Three r187 starts a private rAF even for render() with no animation callback.
      // Stop it after submission: Engine owns the clock, including idle and hidden tabs.
      const three = this.renderer as WebGPURenderer & { _animation?: { stop(): void } };
      three._animation?.stop();
    }
  }

  private fail(error: Error): void {
    if (this.failed || this.disposed) return;
    this.failed = true;
    if (this.options.onError) this.options.onError(error);
    else console.error(error);
  }

  getRenderStats() {
    const { drawCalls, triangles } = this.renderer.info.render;
    return {
      backend: this.backend, quality: this.resolution.quality, pixelRatio: this.ratio,
      drawCalls, triangles, renderedFrames: this.renderedFrames, skippedFrames: this.skippedFrames
    };
  }

  /** Stable, serializable facts for AI clients choosing a rendering path or quality. */
  capabilities() {
    const webgpuDetected = typeof navigator !== 'undefined' && 'gpu' in navigator;
    return {
      backend: this.backend,
      requestedBackend: this.requestedBackend,
      fallback: this.requestedBackend === 'webgpu' && this.backend !== 'webgpu',
      webgpu: { detected: webgpuDetected, active: this.backend === 'webgpu' },
      webgl2: { fallback: true, active: this.backend === 'webgl2' },
      quality: this.resolution.quality,
      pixelRatio: this.ratio,
      devicePixelRatio: typeof devicePixelRatio === 'number' ? devicePixelRatio : 1,
      adaptiveResolution: this.resolution.quality === 'auto'
    };
  }

  onDestroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.observer?.disconnect();
    if (typeof window !== 'undefined') window.removeEventListener('resize', this.resize);
    for (const node of this.snapshot) node.group.removeFromParent();
    this.snapshot = [];
    this.scene.clear();
    for (const resource of this.resources) resource.dispose();
    this.resources.clear();
    void this.renderer.dispose();
  }
}
