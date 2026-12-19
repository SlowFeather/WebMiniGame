import {
  Box3, BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, DirectionalLight,
  Group, HemisphereLight, LOD, LoadingManager, Mesh, PointLight, SphereGeometry, Vector3
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GameObject } from '../../core/GameObject';
import { Model3D, ModelAsset } from '../Model3D';
import { Node3D } from '../Node3D';
import { RenderSystem3D } from '../RenderSystem3D';
import { createLOD } from '../Spatial3D';
import { createSurface } from '../Surface';
import type { SceneObject } from './commands';

export type Prefabs = Record<string, () => ModelAsset>;
export interface Instance {
  id: string;
  spec: SceneObject;
  node: Node3D;
  model?: Model3D;
  lod?: LOD;
  animate: boolean;
  dispose(): void;
}

export function assetPath(path: string) {
  const url = new URL(path, location.href);
  if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol))
    throw new Error('Expected a same-origin asset');
  return url.href;
}

function geometry(kind: SceneObject['kind'], level: number) {
  const n = [40, 20, 10, 6, 4][level];
  switch (kind) {
    case 'cone': return new ConeGeometry(0.5, 1, n);
    case 'sphere': return new SphereGeometry(0.5, n, n / 2);
    case 'cylinder': return new CylinderGeometry(0.5, 0.5, 1, n);
    case 'capsule': return new CapsuleGeometry(0.5, 1, Math.max(2, n / 4), n).scale(1, 0.5, 1);
    default: return new BoxGeometry();
  }
}

/** Stage inactive objects first so a bad clip, factory or URL cannot replace the working scene. */
export async function prepare(view: RenderSystem3D, prefabs: Prefabs, spec: SceneObject, prefix: string) {
  const id = prefix + spec.id;
  const gameObject = new GameObject(spec.name ?? spec.id);
  gameObject.setActive(false);
  const node = gameObject.addComponent(Node3D);
  node.group.userData.sceneId = id;
  const resources: { dispose(): void }[] = [];
  const instance: Instance = {
    id, spec, node, animate: !!spec.animation,
    dispose() {
      if (node.initialized) gameObject.destroy();
      for (const resource of resources) view.release(resource);
      resources.length = 0;
    }
  };
  try {
    node.setPosition(...(spec.position ?? [0, 0, 0])).setRotation(...(spec.rotation ?? [0, 0, 0]))
      .setScale(...(spec.scale ?? [1, 1, 1]));
    const { kind, light, material, lod, animation } = spec;
    if (light) {
      const lamp = light.type === 'sun' ? new DirectionalLight(light.color, light.intensity)
        : light.type === 'sky' ? new HemisphereLight(light.color, 0xb9bdc9, light.intensity)
        : new PointLight(light.color, light.intensity);
      if (light.type === 'sun' && light.shadow) {
        lamp.castShadow = true;
        const shadow = (lamp as DirectionalLight).shadow;
        shadow.mapSize.setScalar(1024);
        shadow.normalBias = 0.018;
        shadow.bias = -0.0003;
        Object.assign(shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.1, far: 80 });
        shadow.camera.updateProjectionMatrix();
      }
      resources.push(view.own(lamp));
      node.add(lamp);
    } else if (kind !== 'group') {
      const distances = [0, ...lod?.distances ?? []];
      let root: Group | undefined;
      if (kind === 'model' || kind === 'prefab') {
        const model = instance.model = gameObject.addComponent(Model3D);
        if (spec.prefab) {
          const asset = prefabs[spec.prefab]();
          model.adopt(asset);
          root = asset.scene;
        } else {
          const manager = new LoadingManager();
          const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
          const local = new Set(['blob:', 'data:']);
          manager.setURLModifier(path => local.has(new URL(path, location.href).protocol) ? path : assetPath(path));
          root = (await model.load(assetPath(spec.source!), loader)).scene;
        }
        if (animation) {
          model.play(animation.clip, animation.repeat, animation.fade, animation.speed);
          model.pause();
        }
      }
      if (!root || lod) {
        const { shading = 'pbr', ...options } = material ?? {};
        const surface = createSurface(view, shading, { color: '#98bfce', ...options });
        resources.push(surface);
        const bounds = root && new Box3().setFromObject(root);
        const levels = distances.map((distance, i) => {
          if (root && !i) return { distance, object: root };
          const shape = geometry(root ? (i === distances.length - 1 ? 'box' : 'sphere') : kind, i);
          resources.push(view.own(shape));
          const mesh = new Mesh(shape, surface);
          mesh.castShadow = mesh.receiveShadow = true;
          if (bounds && !bounds.isEmpty()) {
            bounds.getSize(mesh.scale).max(new Vector3(0.01, 0.01, 0.01));
            bounds.getCenter(mesh.position);
          }
          return { distance, object: mesh };
        });
        if (lod) node.add(instance.lod = createLOD(levels, lod.hysteresis, view.camera));
        else node.add(levels[0].object);
      }
    }
    return instance;
  } catch (error) {
    instance.dispose();
    throw error;
  }
}
