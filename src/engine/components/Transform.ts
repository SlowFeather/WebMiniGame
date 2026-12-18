// engine/components/Transform.ts
import { Component } from '../core/Component';
import { Vector2 } from '../core/Vector2';
import { RenderContext } from '../core/RenderContext';

export class Transform extends Component {
  private _position = Vector2.zero;
  private _scale = Vector2.one;
  private _rotation = 0;
  private _velocity = Vector2.zero;
  private _angularVelocity = 0;
  private moving = false;

  private changed = () => this.gameObject?.notifyTransformChanged();
  private motionChanged = () => {
    const moving = this._velocity.sqrMagnitude > 0 || this._angularVelocity !== 0;
    if (this.moving === moving) return;
    this.moving = moving;
    this.gameObject?.refreshComponent(this);
  };
  private releasePosition = this._position.onChange(this.changed);
  private releaseScale = this._scale.onChange(this.changed);
  private releaseVelocity = this._velocity.onChange(this.motionChanged);

  get isMoving(): boolean { return this.moving; }
  get position(): Vector2 { return this._position; }
  set position(value: Vector2) {
    if (value === this._position) return;
    const changed = !value.equals(this._position);
    this.releasePosition();
    this._position = value;
    this.releasePosition = value.onChange(this.changed);
    if (changed) this.changed();
  }

  get scale(): Vector2 { return this._scale; }
  set scale(value: Vector2) {
    if (value === this._scale) return;
    const changed = !value.equals(this._scale);
    this.releaseScale();
    this._scale = value;
    this.releaseScale = value.onChange(this.changed);
    if (changed) this.changed();
  }

  get rotation(): number { return this._rotation; }
  set rotation(value: number) {
    if (value === this._rotation) return;
    this._rotation = value;
    this.changed();
  }

  get velocity(): Vector2 { return this._velocity; }
  set velocity(value: Vector2) {
    if (value === this._velocity) return;
    this.releaseVelocity();
    this._velocity = value;
    this.releaseVelocity = value.onChange(this.motionChanged);
    this.motionChanged();
  }

  get angularVelocity(): number { return this._angularVelocity; }
  set angularVelocity(value: number) {
    this._angularVelocity = value;
    this.motionChanged();
  }

  onDestroy(): void {
    this.releasePosition();
    this.releaseScale();
    this.releaseVelocity();
    super.onDestroy();
  }
  
  // 阻尼系数（0-1，0表示无阻尼，1表示完全停止）
  public linearDamping: number = 0.1;
  public angularDamping: number = 0.1;
  
  getTypeName(): string {
    return 'Transform';
  }
  

  // 世界坐标（考虑父对象）
  get worldPosition(): Vector2 {
    if (!this.gameObject.parent) {
      return this.position.clone();
    }
    
    return this.gameObject.parent.transform.localToWorld(this.position);
  }

  get worldRotation(): number {
    return this.gameObject.parent
      ? this.gameObject.parent.transform.worldRotation + this.rotation
      : this.rotation;
  }

  get worldScale(): Vector2 {
    if (!this.gameObject.parent) {
      return this.scale.clone();
    }

    const parentScale = this.gameObject.parent.transform.worldScale;
    return new Vector2(
      parentScale.x * this.scale.x,
      parentScale.y * this.scale.y
    );
  }

  // Apply each local transform in order: a non-uniformly scaled parent can shear a rotated child.
  applyTo(context: RenderContext): void {
    this.gameObject.parent?.transform.applyTo(context);
    context.translate(this.position.x, this.position.y);
    context.rotate(this.rotation * Math.PI / 180);
    context.scale(this.scale.x, this.scale.y);
  }

  localToWorld(localPoint: Vector2): Vector2 {
    const scale = this.scale;
    const rotation = this.rotation * Math.PI / 180;
    const scaledX = localPoint.x * scale.x;
    const scaledY = localPoint.y * scale.y;
    const point = new Vector2(
      this.position.x + scaledX * Math.cos(rotation) - scaledY * Math.sin(rotation),
      this.position.y + scaledX * Math.sin(rotation) + scaledY * Math.cos(rotation)
    );
    return this.gameObject.parent?.transform.localToWorld(point) ?? point;
  }

  // 世界到本地坐标转换
  worldToLocal(worldPoint: Vector2): Vector2 {
    const point = this.gameObject.parent?.transform.worldToLocal(worldPoint) ?? worldPoint;
    const delta = point.subtract(this.position);
    const rotation = -this.rotation * Math.PI / 180;
    const rotated = new Vector2(
      delta.x * Math.cos(rotation) - delta.y * Math.sin(rotation),
      delta.x * Math.sin(rotation) + delta.y * Math.cos(rotation)
    );
    const scale = this.scale;
    return new Vector2(
      scale.x !== 0 ? rotated.x / scale.x : 0,
      scale.y !== 0 ? rotated.y / scale.y : 0
    );
  }

  // 朝向某个位置
  lookAt(target: Vector2): void {
    const direction = target.subtract(this.position);
    this.rotation = Math.atan2(direction.y, direction.x) * 180 / Math.PI;
  }
  // 便捷方法
  // 移动
  translate(x: number, y: number): void {
    this.position.set(this.position.x + x, this.position.y + y);
  }
  // 旋转
  rotate(degrees: number): void {
    this.rotation += degrees;
  }
  
  // 设置位置
  setPosition(x: number, y: number): void {
    this.position.set(x, y);
  }
  
  // 获取前方向向量（基于旋转）
  getForward(): Vector2 {
    const rad = this.rotation * Math.PI / 180;
    return new Vector2(Math.cos(rad), Math.sin(rad));
  }
  
  // 获取右方向向量
  getRight(): Vector2 {
    const rad = (this.rotation + 90) * Math.PI / 180;
    return new Vector2(Math.cos(rad), Math.sin(rad));
  }
  
  // 序列化
  serialize(): any {
    return {
      position: { x: this.position.x, y: this.position.y },
      rotation: this.rotation,
      scale: { x: this.scale.x, y: this.scale.y },
      velocity: { x: this.velocity.x, y: this.velocity.y },
      angularVelocity: this.angularVelocity,
      linearDamping: this.linearDamping,
      angularDamping: this.angularDamping
    };
  }
  
  // 反序列化
  deserialize(data: any): void {
    if (data.position) {
      this.position.set(data.position.x || 0, data.position.y || 0);
    }
    if (data.rotation !== undefined) {
      this.rotation = data.rotation;
    }
    if (data.scale) {
      this.scale.set(data.scale.x || 1, data.scale.y || 1);
    }
    if (data.velocity) {
      this.velocity.set(data.velocity.x || 0, data.velocity.y || 0);
    }
    if (data.angularVelocity !== undefined) {
      this.angularVelocity = data.angularVelocity;
    }
    if (data.linearDamping !== undefined) {
      this.linearDamping = data.linearDamping;
    }
    if (data.angularDamping !== undefined) {
      this.angularDamping = data.angularDamping;
    }
  }
  
  // 克隆
  clone(): Transform {
    const cloned = new Transform();
    cloned.position = this.position.clone();
    cloned.rotation = this.rotation;
    cloned.scale = this.scale.clone();
    cloned.velocity = this.velocity.clone();
    cloned.angularVelocity = this.angularVelocity;
    cloned.linearDamping = this.linearDamping;
    cloned.angularDamping = this.angularDamping;
    return cloned;
  }
}
