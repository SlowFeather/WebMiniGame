import {
  AnimationAction, AnimationMixer, Bone, InstancedMesh, LoopOnce, LoopRepeat, Mesh, SkinnedMesh, Texture
} from 'three/webgpu';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Script } from '../components/Script';
import { Node3D } from './Node3D';

export type ModelAsset = Pick<GLTF, 'scene' | 'scenes' | 'animations'>;

function disposeAsset(asset: ModelAsset) {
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
  private asset?: ModelAsset;
  private mixer?: AnimationMixer;
  private action?: AnimationAction;
  private bones: Bone[] = [];
  private fading?: AnimationAction;
  private fadeLeft = 0;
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
    loader.setMeshoptDecoder(MeshoptDecoder);
    const asset = typeof source === 'string'
      ? await loader.loadAsync(source)
      : await loader.parseAsync(source, '');
    if (revision !== this.revision || !this.initialized || !this.node.initialized) {
      disposeAsset(asset);
      throw new DOMException('Model load superseded', 'AbortError');
    }
    this.adopt(asset);
    return asset;
  }

  /** Transfer exclusive ownership of a loaded or procedurally built rig. */
  adopt(asset: ModelAsset): void {
    this.revision++;
    this.release();
    this.asset = asset;
    asset.scene.traverse(child => {
      if ((child as Bone).isBone) this.bones.push(child as Bone);
    });
    this.node.add(asset.scene);
  }

  inspect() {
    return {
      clips: this.asset?.animations.map(({ name, duration }) => ({ name, duration })) ?? [],
      bones: this.bones.map(({ name, rotation, position }, index) => ({
        name, index, rotation: [rotation.x, rotation.y, rotation.z], position: position.toArray()
      })),
      clip: this.action?.getClip().name ?? null, time: this.action?.time ?? 0,
      speed: this.mixer?.timeScale ?? 1, playing: this.enabled && !!this.action?.isRunning()
    };
  }

  pose(which: number | string, rotation: [number, number, number]): void {
    const bone = typeof which === 'number' ? this.bones[which] : this.bones.find(b => b.name === which);
    if (!bone) throw new RangeError(`Unknown bone: ${which}`);
    this.pause();
    bone.rotation.set(...rotation);
    this.node.markDirty();
  }

  play(clip: string | number = 0, repeat = true, fade = 0, speed = 1): void {
    if (!this.asset) throw new Error('Load a model before playing animations');
    const animation = typeof clip === 'number' ? this.asset.animations[clip]
      : this.asset.animations.find(item => item.name === clip);
    if (!animation) throw new RangeError(`Unknown animation: ${clip}`);
    this.mixer ??= new AnimationMixer(this.asset.scene);
    if (!Number.isFinite(speed) || speed <= 0 || !Number.isFinite(fade) || fade < 0)
      throw new RangeError('Invalid animation speed or fade');
    this.mixer.timeScale = speed;
    const previous = this.action;
    this.fading?.stop();
    this.fading = undefined;
    this.action = this.mixer.clipAction(animation).reset().setEffectiveWeight(1);
    this.action.clampWhenFinished = !repeat;
    this.action.setLoop(repeat ? LoopRepeat : LoopOnce, repeat ? Infinity : 1).play();
    if (previous && previous !== this.action) {
      if (fade > 0) {
        this.fading = previous;
        this.fadeLeft = fade;
        this.action.crossFadeFrom(previous, fade, false);
      } else previous.stop();
    }
    this.mixer.update(0);
    this.node.markDirty();
    this.enabled = true;
  }

  pause() { this.enabled = false; }

  resume() {
    if (!this.action) throw new Error('No animation selected');
    if (!this.action.isRunning()) this.action.reset().play();
    this.enabled = true;
  }

  seek(seconds: number) {
    if (!this.action || !this.mixer) throw new Error('No animation selected');
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid time');
    this.fading?.stop();
    this.fading = undefined;
    this.action.stopFading().setEffectiveWeight(1);
    this.action.time = Math.min(seconds, this.action.getClip().duration);
    this.action.paused = false;
    this.mixer.update(0);
    this.node.markDirty();
  }

  update(deltaTime: number): void {
    if (this.action && this.mixer) {
      this.mixer.update(deltaTime);
      if (this.fading && (this.fadeLeft -= deltaTime * this.mixer.timeScale) <= 0) {
        this.fading.stop();
        this.fading = undefined;
      }
      this.node.markDirty();
    }
    if (!this.action?.isRunning() && !this.fading) this.enabled = false;
  }

  private release(): void {
    this.enabled = false;
    if (!this.asset) return;
    this.mixer?.stopAllAction();
    this.mixer?.uncacheRoot(this.asset.scene);
    this.asset.scene.removeFromParent();
    disposeAsset(this.asset);
    this.bones = [];
    this.asset = this.mixer = this.action = this.fading = undefined;
    this.node.markDirty();
  }

  onDestroy(): void {
    this.revision++;
    this.release();
    super.onDestroy();
  }
}
