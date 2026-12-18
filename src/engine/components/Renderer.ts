import { Component } from '../core/Component';
import { RenderContext } from '../core/RenderContext';
import { Vector2 } from '../core/Vector2';
import { Transform } from './Transform';

export interface RenderBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export abstract class Renderer extends Component {
  static readonly componentTypeName: string = 'Renderer';
  static dependencies = [Transform];

  private listeners = new Set<(renderer: Renderer) => void>();
  private _visible = true;
  private _layer = 0;
  private _sortingOrder = 0;

  get visible(): boolean { return this._visible; }
  set visible(value: boolean) {
    if (this._visible === value) return;
    this._visible = value;
    this.markDirty();
  }
  get layer(): number { return this._layer; }
  set layer(value: number) {
    if (this._layer === value) return;
    this._layer = value;
    this.markDirty();
  }
  get sortingOrder(): number { return this._sortingOrder; }
  set sortingOrder(value: number) {
    if (this._sortingOrder === value) return;
    this._sortingOrder = value;
    this.markDirty();
  }

  protected get transform(): Transform { return this.gameObject.transform; }
  abstract render(context: RenderContext): void;

  onDirty(listener: (renderer: Renderer) => void): void { this.listeners.add(listener); }
  offDirty(listener: (renderer: Renderer) => void): void { this.listeners.delete(listener); }
  onTransformChanged(): void { this.markDirty(); }
  markDirty(): void {
    for (const listener of this.listeners) listener(this);
  }

  // Unknown geometry must conservatively cover the viewport, not a guessed box.
  getLocalBounds(): RenderBounds | null { return null; }

  getWorldBounds(): RenderBounds | null {
    const b = this.getLocalBounds();
    if (!b || !b.width || !b.height) return b;
    const t = this.transform;
    const tl = t.localToWorld(new Vector2(b.x, b.y));
    const tr = t.localToWorld(new Vector2(b.x + b.width, b.y));
    const bl = t.localToWorld(new Vector2(b.x, b.y + b.height));
    const br = t.localToWorld(new Vector2(b.x + b.width, b.y + b.height));
    const x = Math.min(tl.x, tr.x, bl.x, br.x);
    const y = Math.min(tl.y, tr.y, bl.y, br.y);
    return {
      x, y,
      width: Math.max(tl.x, tr.x, bl.x, br.x) - x,
      height: Math.max(tl.y, tr.y, bl.y, br.y) - y
    };
  }
}
