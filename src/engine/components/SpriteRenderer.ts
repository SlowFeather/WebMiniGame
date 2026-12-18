import { Renderer } from './Renderer';
import { ResourceManager } from '../core/ResourceManager';
import { RenderContext } from '../core/RenderContext';

export class SpriteRenderer extends Renderer {
  private _spriteId: string | null = null;
  public color: string = '#ffffff';
  private _alpha = 1;
  private _flipX = false;
  private _flipY = false;
  private unsubscribe?: () => void;

  get spriteId(): string | null { return this._spriteId; }
  set spriteId(value: string | null) {
    if (this._spriteId === value) return;
    this.unsubscribe?.();
    this._spriteId = value;
    if (value) this.unsubscribe = ResourceManager.instance.onChange(value, () => this.markDirty());
    this.markDirty();
  }
  get alpha(): number { return this._alpha; }
  set alpha(value: number) {
    if (this._alpha === value) return;
    this._alpha = value;
    this.markDirty();
  }
  get flipX(): boolean { return this._flipX; }
  set flipX(value: boolean) {
    if (this._flipX === value) return;
    this._flipX = value;
    this.markDirty();
  }
  get flipY(): boolean { return this._flipY; }
  set flipY(value: boolean) {
    if (this._flipY === value) return;
    this._flipY = value;
    this.markDirty();
  }

  onDestroy(): void {
    this.unsubscribe?.();
    super.onDestroy();
  }

  getTypeName(): string {
    return 'SpriteRenderer';
  }

  getLocalBounds() {
    const sprite = this.spriteId
      ? ResourceManager.instance.get<HTMLImageElement>(this.spriteId)
      : null;
    const width = sprite?.width || 0;
    const height = sprite?.height || 0;
    return {
      x: -width / 2,
      y: -height / 2,
      width,
      height
    };
  }

  render(context: RenderContext): void {
    if (!this.visible || !this.spriteId) return;

    const sprite = ResourceManager.instance.get<HTMLImageElement>(this.spriteId);
    if (!sprite) return;

    const transform = this.gameObject.transform;
    
    context.save();
    
    // 应用变换
    transform.applyTo(context);
    if (this.flipX || this.flipY) context.scale(this.flipX ? -1 : 1, this.flipY ? -1 : 1);
    
    // 应用透明度
    context.globalAlpha = this.alpha;
    
    // 绘制精灵
    context.drawImage(
      sprite,
      -sprite.width / 2,
      -sprite.height / 2,
      sprite.width,
      sprite.height
    );
    
    context.restore();
  }

  serialize(): any {
    return {
      spriteId: this.spriteId,
      color: this.color,
      alpha: this.alpha,
      flipX: this.flipX,
      flipY: this.flipY,
      visible: this.visible,
      layer: this.layer,
      sortingOrder: this.sortingOrder
    };
  }
}
