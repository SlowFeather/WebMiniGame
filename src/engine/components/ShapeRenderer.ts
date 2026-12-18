import { Renderer } from './Renderer';
import { RenderContext } from '../core/RenderContext';

export enum ShapeType {
  Rectangle = 'rectangle',
  Circle = 'circle',
  Triangle = 'triangle'
}

export class ShapeRenderer extends Renderer {
  private _shapeType = ShapeType.Rectangle;
  private _fillColor = '#ffffff';
  private _strokeColor = '#000000';
  private _strokeWidth = 0;
  private _width = 50;
  private _height = 50;
  private _radius = 25;

  get shapeType(): ShapeType { return this._shapeType; }
  set shapeType(value: ShapeType) {
    if (this._shapeType === value) return;
    this._shapeType = value;
    this.markDirty();
  }
  get fillColor(): string { return this._fillColor; }
  set fillColor(value: string) {
    if (this._fillColor === value) return;
    this._fillColor = value;
    this.markDirty();
  }
  get strokeColor(): string { return this._strokeColor; }
  set strokeColor(value: string) {
    if (this._strokeColor === value) return;
    this._strokeColor = value;
    this.markDirty();
  }
  get strokeWidth(): number { return this._strokeWidth; }
  set strokeWidth(value: number) {
    if (this._strokeWidth === value) return;
    this._strokeWidth = value;
    this.markDirty();
  }
  get width(): number { return this._width; }
  set width(value: number) {
    if (this._width === value) return;
    this._width = value;
    this.markDirty();
  }
  get height(): number { return this._height; }
  set height(value: number) {
    if (this._height === value) return;
    this._height = value;
    this.markDirty();
  }
  get radius(): number { return this._radius; }
  set radius(value: number) {
    if (this._radius === value) return;
    this._radius = value;
    this.markDirty();
  }

  getTypeName(): string {
    return 'ShapeRenderer';
  }

  getLocalBounds() {
    // Include the stroke before scaling, plus the default Canvas miter limit at triangle tips.
    const pad = Math.max(0, this.strokeWidth) * (this.shapeType === ShapeType.Triangle ? 5 : 0.5);
    const circle = this.shapeType === ShapeType.Circle;
    const w = (circle ? this.radius : Math.abs(this.width) / 2) + pad;
    const h = (circle ? this.radius : Math.abs(this.height) / 2) + pad;
    return { x: -w, y: -h, width: w * 2, height: h * 2 };
  }

  render(context: RenderContext): void {
    if (!this.visible || (this.shapeType === ShapeType.Circle && this.radius <= 0)) return;

    const transform = this.transform;
    
    context.save();
    
    // 应用变换
    transform.applyTo(context);
    
    // 设置样式
    context.fillStyle = this.fillColor;
    context.strokeStyle = this.strokeColor;
    context.lineWidth = this.strokeWidth;
    
    // 绘制形状
    switch (this.shapeType) {
      case ShapeType.Rectangle:
        context.fillRect(-this.width / 2, -this.height / 2, this.width, this.height);
        if (this.strokeWidth > 0) {
          context.strokeRect(-this.width / 2, -this.height / 2, this.width, this.height);
        }
        break;
        
      case ShapeType.Circle:
        context.beginPath();
        context.arc(0, 0, this.radius, 0, Math.PI * 2);
        context.fill();
        if (this.strokeWidth > 0) {
          context.stroke();
        }
        break;
        
      case ShapeType.Triangle:
        context.beginPath();
        context.moveTo(0, -this.height / 2);
        context.lineTo(-this.width / 2, this.height / 2);
        context.lineTo(this.width / 2, this.height / 2);
        context.closePath();
        context.fill();
        if (this.strokeWidth > 0) {
          context.stroke();
        }
        break;
    }
    
    context.restore();
  }
  
  serialize(): any {
    return {
      shapeType: this.shapeType,
      fillColor: this.fillColor,
      strokeColor: this.strokeColor,
      strokeWidth: this.strokeWidth,
      width: this.width,
      height: this.height,
      radius: this.radius,
      visible: this.visible,
      layer: this.layer,
      sortingOrder: this.sortingOrder
    };
  }
  
  deserialize(data: any): void {
    if (data.shapeType !== undefined) this.shapeType = data.shapeType;
    if (data.fillColor !== undefined) this.fillColor = data.fillColor;
    if (data.strokeColor !== undefined) this.strokeColor = data.strokeColor;
    if (data.strokeWidth !== undefined) this.strokeWidth = data.strokeWidth;
    if (data.width !== undefined) this.width = data.width;
    if (data.height !== undefined) this.height = data.height;
    if (data.radius !== undefined) this.radius = data.radius;
    if (data.visible !== undefined) this.visible = data.visible;
    if (data.layer !== undefined) this.layer = data.layer;
    if (data.sortingOrder !== undefined) this.sortingOrder = data.sortingOrder;
  }
  
  clone(): ShapeRenderer {
    const cloned = new ShapeRenderer();
    cloned.shapeType = this.shapeType;
    cloned.fillColor = this.fillColor;
    cloned.strokeColor = this.strokeColor;
    cloned.strokeWidth = this.strokeWidth;
    cloned.width = this.width;
    cloned.height = this.height;
    cloned.radius = this.radius;
    cloned.visible = this.visible;
    cloned.layer = this.layer;
    cloned.sortingOrder = this.sortingOrder;
    return cloned;
  }
}
