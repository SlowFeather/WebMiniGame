import { ComponentSystem } from '../core/ComponentSystem';
import type { Component } from '../core/Component';
import { Renderer, RenderBounds } from '../components/Renderer';
import { Engine } from '../core/Engine';
import { RenderContext, Canvas2DRenderContext } from '../core/RenderContext';
import { DirtyRegions, ScreenGrid } from './DirtyRegions';

export interface RenderStats {
  frameCount: number;
  renderedFrames: number;
  skippedFrames: number;
  fullRedraws: number;
  dirtyRegions: number;
  redrawnPixels: number;
  drawnRenderers: number;
}

export class RenderSystem extends ComponentSystem<Renderer> {
  readonly updateWhenEmpty = true;
  private context: RenderContext;
  private camera?: { x: number; y: number; zoom: number };
  private width = 0;
  private height = 0;
  private grid = new ScreenGrid(0);
  private rebuild = true;
  private members = new Set<Renderer>();
  private snapshot?: Renderer[];
  private changed = new Set<Renderer>();
  private lastRegions: RenderBounds[] = [];
  private mode: 'dirty' | 'full' = 'dirty';
  private unsubscribe: Array<() => void> = [];
  private sizeObserver?: ResizeObserver;
  private canvasObserver?: MutationObserver;
  private stats: RenderStats = {
    frameCount: 0, renderedFrames: 0, skippedFrames: 0, fullRedraws: 0,
    dirtyRegions: 0, redrawnPixels: 0, drawnRenderers: 0
  };

  constructor(target: string | HTMLCanvasElement | RenderContext) {
    super();
    if (typeof target === 'string') {
      const canvas = document.getElementById(target);
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error(`Canvas '${target}' not found`);
      target = canvas;
    }
    if (typeof HTMLCanvasElement !== 'undefined' && target instanceof HTMLCanvasElement) {
      const context = target.getContext('2d');
      if (!context) throw new Error('Failed to get 2D context');
      this.context = new Canvas2DRenderContext(context);
    } else {
      this.context = target as RenderContext;
    }
  }

  getComponentTypes(): string[] { return ['Renderer']; }
  getPriority(): number { return 1000; }
  needsNextFrame(): boolean { return this.rebuild || this.changed.size > 0; }

  setRenderMode(mode: 'dirty' | 'full'): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.invalidate();
  }

  getDirtyRegions(): readonly Readonly<RenderBounds>[] { return this.lastRegions; }

  onInit(): void {
    const events = Engine.instance.eventSystem;
    this.unsubscribe.push(
      events.on('camera:move', ({ x, y }) => this.setCamera(x, y, this.getCamera().zoom)),
      events.on('camera:zoom', ({ zoom }) => {
        const { x, y } = this.getCamera();
        this.setCamera(x, y, zoom);
      })
    );
    this.observeCanvas();
    this.invalidate();
  }

  private observeCanvas(): void {
    this.sizeObserver?.disconnect();
    this.canvasObserver?.disconnect();
    if (!(this.context instanceof Canvas2DRenderContext)) return;
    const canvas = this.context.canvas;
    if (typeof MutationObserver !== 'undefined') {
      this.canvasObserver = new MutationObserver(() => this.invalidate());
      this.canvasObserver.observe(canvas, { attributeFilter: ['width', 'height'] });
    }
    const parent = canvas.parentElement;
    if (parent && canvas.dataset.autoResize === 'true' && typeof ResizeObserver !== 'undefined') {
      const resize = () => {
        const w = Math.max(1, parent.clientWidth);
        const h = Math.max(1, parent.clientHeight);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
      };
      this.sizeObserver = new ResizeObserver(resize);
      this.sizeObserver.observe(parent);
      resize();
    }
  }

  onDestroy(): void {
    for (const fn of this.unsubscribe) fn();
    this.unsubscribe.length = 0;
    this.sizeObserver?.disconnect();
    this.canvasObserver?.disconnect();
    for (const renderer of this.members) renderer.offDirty(this.markChanged);
    this.members.clear();
    this.changed.clear();
    this.snapshot = undefined;
    this.grid = new ScreenGrid(0);
    this.context.clear();
  }

  private markChanged = (renderer: Renderer): void => {
    this.changed.add(renderer);
    Engine.instance.requestFrame();
  };

  private syncMembers(renderers: Renderer[], dirty: DirtyRegions): void {
    // Engine groups reuse their array until a member is enabled, added or removed.
    if (renderers === this.snapshot && renderers.length === this.members.size) return;
    const next = new Set(renderers);
    for (const renderer of this.members) {
      if (next.has(renderer)) continue;
      renderer.offDirty(this.markChanged);
      this.changed.delete(renderer);
      this.grid.replace(renderer, undefined, dirty);
    }
    for (const renderer of next) {
      if (this.members.has(renderer)) continue;
      renderer.onDirty(this.markChanged);
      this.changed.add(renderer);
    }
    this.members = next;
    this.snapshot = renderers;
  }

  private screenBounds(renderer: Renderer): RenderBounds | undefined {
    if (!renderer.visible || !this.width || !this.height) return;
    const b = renderer.getWorldBounds();
    if (!b) return { x: 0, y: 0, width: this.width, height: this.height };
    if (!b.width || !b.height) return;
    const topLeft = this.worldToScreen(b.x, b.y);
    const zoom = this.camera?.zoom ?? 1;
    if (topLeft.x >= this.width || topLeft.y >= this.height ||
        topLeft.x + b.width * zoom <= 0 || topLeft.y + b.height * zoom <= 0) return;
    // Pad in device pixels after zoom, and never clip through a fractional pixel.
    const x = Math.max(0, Math.floor(topLeft.x) - 1);
    const y = Math.max(0, Math.floor(topLeft.y) - 1);
    const right = Math.min(this.width, Math.ceil(topLeft.x + b.width * zoom) + 1);
    const bottom = Math.min(this.height, Math.ceil(topLeft.y + b.height * zoom) + 1);
    if (right > x && bottom > y) return { x, y, width: right - x, height: bottom - y };
  }

  update(_deltaTime: number, renderers: Renderer[]): void {
    const { width, height } = this.context;
    const stats = this.stats;
    stats.frameCount++;
    if (this.lastRegions.length) this.lastRegions = [];
    stats.dirtyRegions = stats.drawnRenderers = stats.redrawnPixels = 0;
    if (this.width !== width || this.height !== height) this.rebuild = true;
    if (this.mode === 'dirty' && !this.rebuild && !this.changed.size && renderers === this.snapshot && renderers.length === this.members.size) {
      stats.skippedFrames++;
      return;
    }
    const dirty = new DirtyRegions(width, height);
    if (this.rebuild) {
      this.width = width;
      this.height = height;
      this.grid = new ScreenGrid(width);
      dirty.invalidate();
    }
    this.syncMembers(renderers, dirty);
    const pending = this.rebuild ? this.members : this.changed;
    this.rebuild = false;
    this.changed = new Set();
    for (const renderer of pending) {
      this.grid.replace(renderer, this.screenBounds(renderer), dirty);
    }
    if (this.mode === 'full') dirty.invalidate();
    if (!dirty.rects.length) {
      stats.skippedFrames++;
      return;
    }
    const ctx = this.context;
    if (!ctx.clip || !ctx.rect || !ctx.clearRect) dirty.invalidate();
    this.lastRegions = dirty.rects;
    const visible = this.grid.query(dirty);
    visible.sort((a, b) => a.layer - b.layer || a.sortingOrder - b.sortingOrder || a.componentId - b.componentId);
    stats.renderedFrames++;
    if (dirty.full) stats.fullRedraws++;
    stats.dirtyRegions = dirty.rects.length;
    stats.redrawnPixels = dirty.pixels;
    ctx.save();
    try {
      if (dirty.full) {
        ctx.clear();
      } else {
        ctx.beginPath();
        for (const r of dirty.rects) {
          ctx.clearRect!(r.x, r.y, r.width, r.height);
          ctx.rect!(r.x, r.y, r.width, r.height);
        }
        ctx.clip!();
        ctx.beginPath();
      }
      if (this.camera) {
        ctx.translate(width / 2, height / 2);
        ctx.scale(this.camera.zoom, this.camera.zoom);
        ctx.translate(-this.camera.x, -this.camera.y);
      }
      for (const renderer of visible) {
        try {
          renderer.render(ctx);
          stats.drawnRenderers++;
        } catch (error) {
          console.error(`Error rendering ${renderer.getTypeName()}:`, error);
        }
      }
    } finally {
      ctx.restore();
    }
  }

  invalidate(): void {
    this.rebuild = true;
    Engine.instance.requestFrame();
  }

  renderNow(renderers: Component[]): void {
    this.rebuild = true;
    this.performUpdate(0, renderers);
  }

  getCamera(): { x: number; y: number; zoom: number } {
    return this.camera ? { ...this.camera } : { x: this.context.width / 2, y: this.context.height / 2, zoom: 1 };
  }

  setCamera(x: number, y: number, zoom = 1): void {
    if (![x, y, zoom].every(Number.isFinite) || zoom <= 0) throw new RangeError('Invalid camera');
    if (this.camera?.x === x && this.camera.y === y && this.camera.zoom === zoom) return;
    this.camera = { x, y, zoom };
    this.invalidate();
  }

  screenToWorld(x: number, y: number): { x: number; y: number } {
    const c = this.camera;
    if (!c) return { x, y };
    return { x: (x - this.context.width / 2) / c.zoom + c.x, y: (y - this.context.height / 2) / c.zoom + c.y };
  }

  worldToScreen(x: number, y: number): { x: number; y: number } {
    const c = this.camera;
    if (!c) return { x, y };
    return { x: (x - c.x) * c.zoom + this.context.width / 2, y: (y - c.y) * c.zoom + this.context.height / 2 };
  }

  getRenderContext(): RenderContext { return this.context; }
  setRenderContext(context: RenderContext): void {
    this.context = context;
    this.observeCanvas();
    this.invalidate();
  }
  getRenderStats(): RenderStats { return { ...this.stats }; }
}
