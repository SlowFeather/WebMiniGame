import { Camera, LOD, Object3D, Vector3 } from 'three/webgpu';
import { ComponentSystem } from '../core/ComponentSystem';
import { Engine } from '../core/Engine';
import type { XYZ } from './Physics3D';
import type { RenderSystem3D } from './RenderSystem3D';

class ViewLOD extends LOD {
  constructor(private primary?: Camera) { super(); }

  override update(camera: Camera) {
    // A later shadow pass must not overwrite the main view's level or hysteresis.
    if (!this.primary || camera === this.primary) super.update(camera);
  }
}

/** The renderer updates LOD after world matrices have been synchronized. */
export function createLOD(levels: { distance: number; object: Object3D }[], hysteresis = 0.12,
  primary: Camera | undefined = Engine.instance.getSystem<RenderSystem3D>('Render3D')?.camera) {
  if (!levels.length || levels[0].distance !== 0 || !(hysteresis >= 0 && hysteresis < 1) ||
      levels.some(({ distance }, i) => !Number.isFinite(distance) || i > 0 && distance <= levels[i - 1].distance))
    throw new RangeError('LOD distances must start at zero and increase');
  const lod = new ViewLOD(primary);
  levels.forEach(({ distance, object }, index) => {
    object.visible = index === 0;
    lod.addLevel(object, distance, hysteresis);
  });
  return lod;
}

export interface ChunkSource {
  id: string;
  center: XYZ;
  radius: number;
  margin?: number;
  load(signal: AbortSignal): Promise<{ mount(): void; dispose(): void }>;
}
interface Slot {
  source: ChunkSource;
  state: 'cold' | 'loading' | 'ready' | 'failed';
  request?: AbortController;
  content?: Awaited<ReturnType<ChunkSource['load']>>;
  error?: string;
}

export class ChunkSystem3D extends ComponentSystem {
  readonly updateWhenEmpty = true;
  private slots = new Map<string, Slot>();
  private eye = new Vector3();
  private last = new Vector3(Infinity, Infinity, Infinity);

  constructor(private camera: Camera, private invalidate: () => void, private limit = 3) { super(); }
  getComponentTypes() { return []; }
  getPriority() { return 200; }
  needsNextFrame() { return false; }

  add(source: ChunkSource) {
    if (!(source.radius > 0) || (source.margin ?? 0) < 0) throw new RangeError('Invalid chunk bounds');
    this.remove(source.id);
    this.slots.set(source.id, { source, state: 'cold' });
    this.refresh();
  }
  remove(id: string) {
    const slot = this.slots.get(id);
    if (!slot) return;
    this.slots.delete(id);
    this.unload(slot);
    this.refresh();
  }
  retry(id: string) {
    const slot = this.slots.get(id);
    if (!slot) throw new Error(`Unknown chunk: ${id}`);
    this.unload(slot);
    this.refresh();
  }
  status() {
    return Array.from(this.slots, ([id, { state, error }]) => ({ id, state, error }));
  }
  private refresh() {
    this.last.x = Infinity;
    Engine.instance.requestFrame();
  }
  private unload(slot: Slot) {
    slot.request?.abort();
    slot.request = undefined;
    slot.content?.dispose();
    slot.content = undefined;
    slot.error = undefined;
    slot.state = 'cold';
  }
  update() {
    this.camera.getWorldPosition(this.eye);
    if (this.last.equals(this.eye)) return;
    this.last.copy(this.eye);
    let loading = 0;
    const candidates: { slot: Slot; distance: number }[] = [];
    for (const slot of this.slots.values()) {
      const { center: [x, y, z], radius, margin = radius * 0.2 } = slot.source;
      const distance = Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z);
      if (distance > radius + margin && slot.state !== 'cold') this.unload(slot);
      if (slot.state === 'loading') loading++;
      if (slot.state === 'cold' && distance <= radius) candidates.push({ slot, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    for (const { slot } of candidates.slice(0, Math.max(0, this.limit - loading))) void this.load(slot);
  }
  private async load(slot: Slot) {
    const request = slot.request = new AbortController();
    slot.state = 'loading';
    try {
      const content = await slot.source.load(request.signal);
      if (request.signal.aborted) { content.dispose(); return; }
      slot.content = content;
      content.mount();
      slot.state = 'ready';
    } catch (error) {
      if (request.signal.aborted) return;
      slot.content?.dispose();
      slot.content = undefined;
      slot.state = 'failed';
      slot.error = String(error);
    } finally {
      if (!request.signal.aborted) {
        slot.request = undefined;
        this.refresh();
        this.invalidate();
      }
    }
  }
  onDestroy() {
    for (const slot of this.slots.values()) this.unload(slot);
    this.slots.clear();
  }
}
