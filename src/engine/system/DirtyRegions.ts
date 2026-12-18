import type { RenderBounds as Rect, Renderer } from '../components/Renderer';

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height;
}

export class DirtyRegions {
  readonly rects: Rect[] = [];
  full = false;
  pixels = 0;

  constructor(private width: number, private height: number) {}

  invalidate(): void {
    this.full = true;
    this.pixels = this.width * this.height;
    this.rects.length = 0;
    if (this.pixels) this.rects.push({ x: 0, y: 0, width: this.width, height: this.height });
  }

  add(rect: Rect | undefined): void {
    if (!rect || this.full) return;
    let target = rect;
    // Restart after a merge: the enlarged box can now overlap earlier boxes.
    for (let i = this.rects.length - 1; i >= 0; i--) {
      const other = this.rects[i];
      if (!intersects(target, other)) continue;
      const x = Math.min(target.x, other.x);
      const y = Math.min(target.y, other.y);
      target = {
        x, y,
        width: Math.max(target.x + target.width, other.x + other.width) - x,
        height: Math.max(target.y + target.height, other.y + other.height) - y
      };
      this.rects.splice(i, 1);
      this.pixels -= other.width * other.height;
      i = this.rects.length;
    }
    this.rects.push(target);
    this.pixels += target.width * target.height;
    if (this.rects.length > 64 || this.pixels >= this.width * this.height * 0.65) this.invalidate();
  }
}

// Only clipped integer screen bounds enter the grid. Offscreen objects cost no cells.
export class ScreenGrid {
  private cells = new Map<number, Set<Renderer>>();
  private bounds = new Map<Renderer, Rect>();
  private columns: number;
  private static readonly size = 128;

  constructor(width: number) {
    this.columns = Math.ceil(width / ScreenGrid.size);
  }

  private visit(rect: Rect, fn: (key: number) => void): void {
    const size = ScreenGrid.size;
    const right = Math.ceil((rect.x + rect.width) / size);
    const bottom = Math.ceil((rect.y + rect.height) / size);
    for (let y = Math.floor(rect.y / size); y < bottom; y++) {
      for (let x = Math.floor(rect.x / size); x < right; x++) fn(y * this.columns + x);
    }
  }

  replace(renderer: Renderer, next: Rect | undefined, dirty: DirtyRegions): void {
    const old = this.bounds.get(renderer);
    dirty.add(old);
    if (old && next && old.x === next.x && old.y === next.y &&
        old.width === next.width && old.height === next.height) return;
    if (old) {
      this.visit(old, key => {
        const cell = this.cells.get(key)!;
        cell.delete(renderer);
        if (!cell.size) this.cells.delete(key);
      });
      this.bounds.delete(renderer);
    }
    if (next) {
      this.bounds.set(renderer, next);
      this.visit(next, key => {
        let cell = this.cells.get(key);
        if (!cell) this.cells.set(key, cell = new Set());
        cell.add(renderer);
      });
      dirty.add(next);
    }
  }

  query(dirty: DirtyRegions): Renderer[] {
    if (dirty.full) return [...this.bounds.keys()];
    const result = new Set<Renderer>();
    for (const rect of dirty.rects) {
      this.visit(rect, key => {
        const cell = this.cells.get(key);
        if (!cell) return;
        for (const renderer of cell) {
          if (intersects(rect, this.bounds.get(renderer)!)) result.add(renderer);
        }
      });
    }
    return [...result];
  }
}
