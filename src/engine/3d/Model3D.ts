import {
  AnimationAction, AnimationMixer, InstancedMesh, LoopOnce, LoopRepeat, Mesh, SkinnedMesh, Texture
} from 'three/webgpu';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Script } from '../components/Script';
import { Node3D } from './Node3D';

function disposeAsset(asset: GLTF) {
  const resources = new Set<{ dispose(): void }>();
  const bitmaps = new Set<ImageBitmap>();
  for (const scene of asset.scenes) {
    scene.traverse(object => {
      const mesh = object as Mesh;
      if (!mesh.geometry) return;
      resources.add(mesh.geometry);
      if ((mesh as InstancedMesh).isInstancedMesh) resources.add(mesh as InstancedMesh);
      if ((mesh as SkinnedMesh).isSkinnedMesh) resources.add((mesh as SkinnedMesh).skeleton);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        resources.add(material);
        for (const value of Object.values(material)) {
          if (!(value instanceof Texture)) continue;
          resources.add(value);
          if (typeof ImageBitmap !== 'undefined' && value.image instanceof ImageBitmap) bitmaps.add(value.image);
        }
      }
    });
  }
  for (const resource of resources) resource.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}

/** Optional glTF module. One component owns one independently loaded asset. */
export class Model3D extends Script {
  static dependencies = [Node3D];
  private node!: Node3D;
  private asset?: GLTF;
  private mixer?: AnimationMixer;
  private action?: AnimationAction;
  private revision = 0;

  getTypeName() { return 'Model3D'; }
  start() {}

  onInit(): void {
    super.onInit();
    this.node = this.getDependency(Node3D);
    this.enabled = false;
  }

  async load(source: string | ArrayBuffer, loader = new GLTFLoader()): Promise<GLTF> {
    const revision = ++this.revision;
    const asset = typeof source === 'string'
      ? await loader.loadAsync(source)
      : await loader.parseAsync(source, '');
    if (revision !== this.revision || !this.initialized || !this.node.initialized) {
      disposeAsset(asset);
      throw new DOMException('Model load superseded', 'AbortError');
    }
    this.release();
    this.asset = asset;
    this.node.add(asset.scene);
    return asset;
  }

  play(clip: string | number = 0, repeat = true): void {
    if (!this.asset) throw new Error('Load a model before playing animations');
    const animation = typeof clip === 'number' ? this.asset.animations[clip]
      : this.asset.animations.find(item => item.name === clip);
    if (!animation) throw new RangeError(`Unknown animation: ${clip}`);
    this.mixer ??= new AnimationMixer(this.asset.scene);
    this.action?.stop();
    this.action = this.mixer.clipAction(animation).reset();
    this.action.clampWhenFinished = !repeat;
    this.action.setLoop(repeat ? LoopRepeat : LoopOnce, repeat ? Infinity : 1).play();
    this.enabled = true;
  }

  update(deltaTime: number): void {
    if (this.action && this.mixer) {
      this.mixer.update(deltaTime);
      this.node.markDirty();
    }
    if (!this.action?.isRunning()) this.enabled = false;
  }

  private release(): void {
    this.enabled = false;
    if (!this.asset) return;
    this.mixer?.stopAllAction();
    this.mixer?.uncacheRoot(this.asset.scene);
    this.asset.scene.removeFromParent();
    disposeAsset(this.asset);
    this.asset = this.mixer = this.action = undefined;
    this.node.markDirty();
  }

  onDestroy(): void {
    this.revision++;
    this.release();
    super.onDestroy();
  }
}
