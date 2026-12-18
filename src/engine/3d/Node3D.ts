import { Group, Object3D } from 'three/webgpu';
import { Component } from '../core/Component';
import { Engine } from '../core/Engine';
import type { RenderSystem3D } from './RenderSystem3D';

/** A GameObject's local 3D transform, independent of the pixel-based 2D Transform. */
export class Node3D extends Component {
  static readonly componentTypeName: string = 'Node3D';
  readonly group = new Group();

  getTypeName(): string { return 'Node3D'; }

  onInit(): void {
    super.onInit();
    this.group.name = this.gameObject.name;
  }

  add(...objects: Object3D[]): this {
    this.group.add(...objects);
    return this.markDirty();
  }

  setPosition(x: number, y: number, z: number): this {
    const position = this.group.position;
    if (position.x === x && position.y === y && position.z === z) return this;
    this.group.position.set(x, y, z);
    return this.markDirty();
  }

  setRotation(x: number, y: number, z: number): this {
    const rotation = this.group.rotation;
    if (rotation.x === x && rotation.y === y && rotation.z === z) return this;
    this.group.rotation.set(x, y, z);
    return this.markDirty();
  }

  setScale(x: number, y = x, z = x): this {
    const scale = this.group.scale;
    if (scale.x === x && scale.y === y && scale.z === z) return this;
    this.group.scale.set(x, y, z);
    return this.markDirty();
  }

  markDirty(): this {
    Engine.instance.getSystem<RenderSystem3D>('Render3D')?.invalidate();
    return this;
  }

  onTransformChanged(hierarchyChanged: boolean): void {
    // GameObject reparenting does not necessarily change the active component list.
    if (hierarchyChanged) Engine.instance.getSystem<RenderSystem3D>('Render3D')?.invalidateHierarchy();
  }

  onDestroy(): void {
    this.group.removeFromParent();
    this.group.clear();
    super.onDestroy();
  }
}
