import * as T from 'three/webgpu';
import type { ModelAsset } from '../engine/3d/Model3D';
import type { SceneFile, SceneObject } from '../engine/3d/scene';

type Point = [number, number, number];

// Batch the small, repeated details of each prefab by geometry.
function build(draw: (part: (type: 'box' | 'stone' | 'post' | 'roof', color: string, p: Point, s: Point,
  rotation?: Point) => void) => void): ModelAsset {
  const scene = new T.Group();
  const shapes = {
    box: () => new T.BoxGeometry(),
    stone: () => new T.DodecahedronGeometry(0.5),
    post: () => new T.CylinderGeometry(0.5, 0.5, 1, 12),
    roof: () => new T.CylinderGeometry(0.22, 0.7, 1, 4).rotateY(Math.PI / 4)
  };
  const batches = new Map<keyof typeof shapes, { matrix: T.Matrix4; color: T.Color }[]>();
  const dummy = new T.Object3D();
  draw((type, color, p, s, rotation = [0, 0, 0]) => {
    dummy.position.set(...p);
    dummy.scale.set(...s);
    dummy.rotation.set(...rotation);
    dummy.updateMatrix();
    if (!batches.has(type)) batches.set(type, []);
    batches.get(type)!.push({ matrix: dummy.matrix.clone(), color: new T.Color(color) });
  });
  const material = new T.MeshStandardMaterial({ roughness: 0.86, flatShading: true });
  for (const [type, batch] of batches) {
    const mesh = new T.InstancedMesh(shapes[type](), material, batch.length);
    batch.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.receiveShadow = mesh.castShadow = true;
    scene.add(mesh);
  }
  return { scene, scenes: [scene], animations: [] };
}

const ink = '#222a39', red = '#e53720', gold = '#ffbd45';
function gate() {
  return build(add => {
    for (const side of [-1, 1]) {
      const x = side * 1.42;
      add('post', red, [x, 1.68, 0], [0.3, 3.36, 0.3], [0, 0, 0.044 * side]);
      add('post', '#78828d', [x + side * 0.07, 0.12, 0], [0.58, 0.24, 0.58]);
      add('post', ink, [x + side * 0.06, 0.43, 0], [0.34, 0.49, 0.34]);
      for (const h of [0.69, 2.38, 3.04]) add('post', gold, [x + (1.68 - h) * side * 0.044, h, 0], [0.33, 0.054, 0.33]);
      add('box', red, [x * 1.36, 3.34, 0], [1.1, 0.17, 0.52], [0, 0, side * 0.14]);
      add('box', ink, [x * 1.4, 3.51, 0], [1.22, 0.19, 0.7], [0, 0, side * 0.14]);
      add('box', gold, [x * 1.81, 3.61, 0], [0.06, 0.21, 0.73], [0, 0, side * 0.14]);
    }
    add('box', red, [0, 2.55, 0], [4.04, 0.21, 0.21]);
    add('box', red, [0, 3.26, 0], [2.9, 0.18, 0.52]);
    add('box', ink, [0, 3.43, 0], [2.86, 0.19, 0.7]);
    add('box', gold, [0, 2.9, 0.15], [0.53, 0.68, 0.13]);
    add('box', ink, [0, 2.9, 0.23], [0.44, 0.61, 0.05]);
    add('box', gold, [0, 2.9, 0.27], [0.18, 0.18, 0.04], [0, 0, Math.PI / 4]);
    for (let i = -8; i <= 8; i++) {
      const x = i * 0.16, y = 2.03 + x * x * 0.16;
      add('post', '#e8b762', [x, y, 0.12], [0.06, 0.19, 0.06], [0, 0, 1.57 + x * 0.32]);
      if (i % 3 === 0) {
        add('box', '#fff6d9', [x, y - 0.09, 0.12], [0.086, 0.19, 0.03], [0, 0, 0.4]);
        add('box', '#fff6d9', [x, y - 0.23, 0.12], [0.086, 0.16, 0.03], [0, 0, -0.4]);
      }
    }
  });
}

function cherry() {
  return build(add => {
    const trunk = '#593748';
    add('post', trunk, [0, 0.78, 0], [0.45, 1.63, 0.44], [0, 0, -0.18]);
    add('post', trunk, [-0.06, 1.93, 0], [0.32, 1.22, 0.32], [0, 0, 0.45]);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const x = Math.cos(a), z = Math.sin(a);
      const h = 2.1 + (i % 4) * 0.25;
      add('box', trunk, [x * 0.54, h - 0.42, z * 0.54], [0.18, 1.55, 0.18], [0, -a, -0.9]);
      for (let j = 0; j < 5; j++) {
        const r = j === 0 ? 1.95 : 1.1 + Math.sin(i + j) * 0.32;
        add('stone', ['#ec6598', '#ffa4ba', '#ffb9cd', '#f881a9', '#ffccce'][j],
          [x * 1.08 + 0.5 * Math.cos(j * 2), h + j * 0.13, z * 1.08 + 0.46 * Math.sin(j * 2)],
          [r, r * 0.72, r], [0.1, a, j * 0.15]);
      }
    }
    add('stone', '#ffb4ca', [0, 3.37, 0], [2.22, 1.36, 2.37]);
  });
}

function garden() {
  return build(add => {
    add('box', '#455564', [0, -0.52, 0], [9.6, 0.72, 7.4]);
    add('box', '#799d49', [0, -0.12, 0], [9.7, 0.24, 7.5]);
    for (let i = 0; i < 12; i++) {
      for (const side of [-1, 1]) {
        add('box', ['#d5d3ba', '#bac0ac', '#aaa99d'][(i + side + 1) % 3],
          [side * 0.48, 0.018, i * 0.62 - 3.41], [0.9, 0.074, 0.57], [0, Math.sin(i) * 0.025, 0]);
      }
    }
    for (let i = 0; i < 70; i++) {
      const a = i * 2.39996;
      const x = 4.57 * Math.min(1, Math.max(-1, Math.sin(a) * 1.44));
      const z = 3.47 * Math.min(1, Math.max(-1, Math.cos(a) * 1.44));
      const r = 0.88 + Math.sin(i * 16) * 0.34;
      add('stone', ['#667586', '#7e8285', '#536575'][i % 3], [x, -0.48, z], [r, r * 1.24, r], [0, a, 0.2]);
      if (Math.abs(x) > 1.2 && i % 3 === 1)
        add('stone', '#569638', [x, 0.07, z], [r, r * 0.72, r], [0, a, 0.1]);
    }
    for (let i = 0; i < 170; i++) {
      const x = Math.sin(i * 107) * 4.48, z = Math.cos(i * 17) * 3.45;
      if (Math.abs(x) < 1.13) continue;
      add('stone', ['#97bc44', '#639840', '#aacc50'][i % 3], [x, 0.015, z], [0.44, 0.26, 0.38]);
      if (i % 2 === 0) add('stone', i % 4 ? '#fffedd' : '#ffd34a', [x, 0.17, z], [0.12, 0.14, 0.12]);
    }
    for (let i = 0; i < 80; i++)
      add('box', '#ffabc1', [Math.cos(i * 17) * 2.8 - 1.4, 0.066, Math.sin(i * 21) * 3.3],
        [0.062, 0.012, 0.12], [0, i * 3, 0]);
  });
}

function lantern() {
  return build(add => {
    add('box', '#637280', [0, 0.1, 0], [0.56, 0.2, 0.56]);
    add('post', '#77828c', [0, 0.5, 0], [0.24, 0.78, 0.24]);
    add('box', '#415561', [0, 0.88, 0], [0.58, 0.14, 0.58]);
    add('box', '#ffda74', [0, 1.14, 0], [0.39, 0.45, 0.39]);
    for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2])
      add('box', ink, [x, 1.16, z], [0.048, 0.48, 0.048]);
    add('roof', '#334355', [0, 1.49, 0], [0.78, 0.3, 0.78]);
    add('stone', '#859698', [0, 1.73, 0], [0.23, 0.27, 0.23]);
  });
}

export function banner(): ModelAsset {
  const asset = build(add => {
    add('post', ink, [0, 1.24, 0], [0.066, 2.48, 0.066]);
    add('post', gold, [0, 2.48, 0], [0.11, 0.16, 0.11]);
    add('box', ink, [0.47, 2.31, 0], [1.09, 0.046, 0.052]);
    add('box', '#687883', [0, 0.075, 0], [0.39, 0.15, 0.39]);
  });
  const cloth = new T.PlaneGeometry(0.86, 1.5, 10, 18).translate(0.49, -0.75, 0);
  const indices: number[] = [], weights: number[] = [], colors: number[] = [];
  const vertices = cloth.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = -vertices.getY(i);
    const t = y / 0.75, b = Math.min(1, Math.floor(t));
    indices.push(b, b + 1, 0, 0);
    weights.push(1 - (t - b), t - b, 0, 0);
    const pattern = Math.abs(x - 0.49) + Math.abs(y - 0.62);
    colors.push(...new T.Color(y > 1.39 || (pattern < 0.35 && pattern > 0.13) ? '#ffedaa' : '#008f92').toArray());
  }
  cloth.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4));
  cloth.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  cloth.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.SkinnedMesh(cloth, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }));
  const bones = ['Pole', 'Fold', 'Tip'].map(name => Object.assign(new T.Bone(), { name }));
  bones[0].add(bones[1]);
  bones[1].add(bones[2]);
  bones[1].position.y = bones[2].position.y = -0.75;
  mesh.add(bones[0]);
  mesh.bind(new T.Skeleton(bones));
  mesh.position.y = 2.29;
  mesh.castShadow = true;
  asset.scene.add(mesh);
  asset.animations = ['Breeze', 'Gust'].map((name, i) => {
    const k = i ? 0.83 : 0.32;
    const times = [0, 0.5, 1, 1.5, 2].map(n => n / (1 + i));
    return new T.AnimationClip(name, -1, [
      new T.NumberKeyframeTrack('Fold.rotation[x]', times, [0, k, 0, -k, 0]),
      new T.NumberKeyframeTrack('Tip.rotation[x]', times, [-k, 0, k, 0, -k])
    ]);
  });
  return asset;
}

export const prefabs = { gate, garden, cherry, lantern, banner };
export const gardenScene: SceneFile = {
  version: 1, name: '绯樱庭院', settings: { background: '#414b55', quality: 'auto', fps: 60 },
  camera: { position: [6.4, 6.4, 12.5], target: [0, 1.12, 0], fov: 39 },
  objects: [
    { id: 'gate', kind: 'prefab', prefab: 'gate', name: '朱红鸟居', position: [0, 0, -0.52] },
    { id: 'flag', kind: 'prefab', prefab: 'banner', name: '风旗', position: [2.4, 0, 0.67], animation: { clip: 'Breeze' } },
    { id: 'orb', kind: 'sphere', name: '金色弹球', scale: [0.75, 0.75, 0.75], position: [0, 1.5, 1.82],
      material: { shading: 'pbr', color: '#ffad19', roughness: 0.26, metalness: 0.28 },
      body: { type: 'dynamic', shape: 'sphere', restitution: 0.78, ccd: true }, lod: { distances: [18, 32] } },
    { id: 'floor', kind: 'prefab', prefab: 'garden', name: '庭院台地', position: [0, -0.02, 0],
      body: { type: 'fixed', shape: 'box', size: [9.7, 0.12, 7.5], restitution: 0.65 } },
    { id: 'trees', kind: 'group', name: '樱花林' },
    { id: 'west', parent: 'trees', name: '西樱', kind: 'prefab', prefab: 'cherry', position: [-3.12, 0, -1.57],
      scale: [1.18, 1.21, 1.18] },
    { id: 'east', parent: 'trees', name: '东樱', kind: 'prefab', prefab: 'cherry', position: [3.11, 0, -2.23],
      scale: [0.9, 0.88, 0.9] },
    { id: 'sun', kind: 'light', name: '日光', position: [4, 9, 6],
      light: { type: 'sun', color: '#ffedcd', intensity: 2.55, shadow: true } },
    { id: 'sky', kind: 'light', name: '天空光', light: { type: 'sky', color: '#fffaff', intensity: 1.85 } }
  ],
  chunks: [-1, 1].map(side => ({
    id: side < 0 ? 'west-path' : 'east-path', center: [side * 1.78, 0, 1], radius: 42, margin: 3,
    objects: [-2.5, 2.55].map((z, i): SceneObject => ({
      id: `lamp-${i}`, kind: 'prefab', prefab: 'lantern', name: '石灯', position: [side * 1.78, 0, z]
    }))
  }))
};
