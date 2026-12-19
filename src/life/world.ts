import * as T from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createGame3D, createSurface, type Backend, type RenderSystem3D } from '../engine/3d';
import { type Journey } from './journey';
import { random, rhythmBeat, TAU } from './levels';
import { dot, fill, linear, ring, spark } from './art';
import { arrows, bridgeOpen } from './rooms';
import { paintFloor, paintWeatherBridge } from './room-art';
import clocktowerUrl from './assets/oldstreet-clocktower.glb';
import travelerUrl from './assets/aftertide-traveler.glb';
import memoryTreeUrl from './assets/memory-umbrella-tree.glb';

type Point = [number, number, number];
const gold = '#ffbf63', milk = '#fff4cb', coral = '#ea4c3e', blue = '#254664', teal = '#52d8bd';
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

function horizon(seed: number, night: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536; canvas.height = 1024;
  const c = canvas.getContext('2d')!, rng = random(seed);
  c.fillStyle = linear(c, 0, 1024, night
    ? ['#191e41', '#643a68', '#e77c78', '#664269', '#243755']
    : ['#3d6c9b', '#e99e9b', '#ffcf96', '#8e6e95', '#384771']);
  c.fillRect(0, 0, 1536, 1024);
  dot(c, 1000, 340, 223, '#fff1be');
  for (let i = 0; i < 7; i++) ring(c, 1000, 340, 262 + i * 58, '#fff3bb7a', 1);
  for (let i = 0; i < 130; i++) {
    const x = rng() * 1536, y = 410 * rng();
    c.beginPath(); c.ellipse(x, y, 140 * rng(), rng() * 18, -0.07, 0, TAU); fill(c, '#ffecce26');
    spark(c, x, y, rng() * 7);
  }
  for (let j = 0; j < 4; j++) {
    const h = 530 + j * 111;
    c.fillStyle = ['#d58181', '#ae6a83', '#815677', '#4b4d77'][j];
    for (let i = 0; i < 46; i++) {
      const x = rng() * 1620 - 80, b = 50 + 190 * rng(), w = 34 + 90 * rng();
      c.fillRect(x, h - b, w, b);
      if (rng() > 0.7) c.fillRect(x + w * 0.5, h - b - 64, 3, 70);
      for (let k = 0; k < 10; k++) {
        const tx = x + w * 0.27 * (k % 3 + 0.5), ty = h - b + 15 + Math.floor(k / 3) * 22;
        if (rng() > 0.57) {
          c.save(); c.fillStyle = '#fff0bb66'; c.fillRect(tx, ty, 6, 8); c.restore();
        }
      }
    }
    c.fillRect(0, h, 1536, 1024 - h);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

/** Project a point rotated in the XW and YZ planes from R4 into the playable R3 scene. */
export function project4(index: number, t: number): Point {
  const [x, y, z, w] = [1, 2, 4, 8].map(mask => index & mask ? 1 : -1);
  const a = 0.29 * Math.sin(t * 0.23) + 0.26, b = 0.39 + 0.23 * Math.cos(t * 0.28);
  const d = 3.45 / (2.84 - w * Math.cos(a) + x * Math.sin(a));
  return [(x * Math.cos(a) + w * Math.sin(a)) * d, (y * Math.cos(b) - z * Math.sin(b)) * d,
    (z * Math.cos(b) + y * Math.sin(b)) * d];
}

class Pieces {
  private materials = new Map<string, T.MeshToonMaterial | T.MeshStandardMaterial>();
  private shapes = {
    box: new T.BoxGeometry(), stone: new T.DodecahedronGeometry(0.5),
    cone: new T.ConeGeometry(0.5, 1, 10), post: new T.CylinderGeometry(0.5, 0.5, 1, 16),
    sphere: new T.SphereGeometry(0.5, 18, 12), circle: new T.TorusGeometry(0.5, 0.038, 6, 44),
    canopy: new T.CylinderGeometry(0.13, 0.5, 1, 10)
  };
  constructor(private view: RenderSystem3D) {
    for (const shape of Object.values(this.shapes)) view.own(shape);
  }
  surface(color: string, light = false) {
    const key = color + light;
    let m = this.materials.get(key);
    if (!m) {
      m = createSurface(this.view, 'npr', {
        color, emissive: light ? color : '#000000', emissiveIntensity: light ? 0.65 : 0
      });
      this.materials.set(key, m);
    }
    return m;
  }
  tile(symbol: string, open = false) {
    const key = `tile:${symbol}:${open}`;
    let m = this.materials.get(key);
    if (!m) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 128;
      const c = tile.getContext('2d')!;
      c.setTransform(128, 0, 0, 128, 64, 64);
      if (symbol === 'rain' || symbol === 'sun') paintWeatherBridge(c, symbol === 'rain', open);
      else paintFloor(c, symbol, open);
      const map = this.view.own(new T.CanvasTexture(tile));
      map.colorSpace = T.SRGBColorSpace;
      m = createSurface(this.view, 'npr', { map });
      this.materials.set(key, m);
    }
    return m;
  }
  put(parent: T.Group, shape: keyof Pieces['shapes'], color: string, p: Point, s: Point, light = false) {
    const mesh = new T.Mesh(this.shapes[shape], this.surface(color, light));
    mesh.position.set(...p); mesh.scale.set(...s);
    mesh.receiveShadow = mesh.castShadow = !light;
    parent.add(mesh);
    return mesh;
  }
  batch(root: T.Group, dynamic: Set<T.Mesh>) {
    const batches = new Map<string,
      T.Mesh<T.BufferGeometry, T.MeshToonMaterial | T.MeshStandardMaterial>[]>();
    for (const obj of root.children) {
      if (!(obj instanceof T.Mesh) || dynamic.has(obj)) continue;
      // An instance tint multiplies diffuse light, but cannot tint a shared white emission.
      const key = `${obj.geometry.uuid}/${obj.castShadow ? 'solid' : obj.material.uuid}`;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key)!.push(obj);
    }
    for (const group of batches.values()) {
      if (group.length < 2) continue;
      const first = group[0];
      const mesh = this.view.own(new T.InstancedMesh(first.geometry,
        first.castShadow ? this.surface('#ffffff') : first.material, group.length));
      mesh.castShadow = mesh.receiveShadow = first.castShadow;
      group.forEach((obj, i) => {
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
        if (first.castShadow) mesh.setColorAt(i, obj.material.color);
        obj.removeFromParent();
      });
      root.add(mesh);
    }
  }
}

export async function makeWorld(canvas: HTMLCanvasElement, backend: Backend, fail: (e: Error) => void, wake: () => void) {
  const { view } = await createGame3D({ canvas, backend, quality: 'auto', onError: fail });
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  function ownModel(model: T.Group) {
    const modelResources = new Set<{ dispose(): void }>();
    model.traverse(object => {
      const mesh = object as T.Mesh;
      if (!mesh.isMesh) return;
      modelResources.add(mesh.geometry);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        modelResources.add(material);
        for (const resource of Object.values(material)) {
          if ((resource as T.Texture)?.isTexture) modelResources.add(resource as T.Texture);
        }
      }
    });
    for (const resource of modelResources) view.own(resource);
  }
  const { scene, camera } = view;
  const pieces = new Pieces(view);
  const sun = view.own(new T.DirectionalLight('#fff1dc', 2.05));
  sun.position.set(-5, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(1024);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.1, far: 40 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.0004;
  view.renderer.shadowMap.enabled = true;
  view.renderer.shadowMap.type = T.PCFShadowMap;
  view.renderer.toneMapping = T.ACESFilmicToneMapping;
  view.renderer.toneMappingExposure = 1.08;
  scene.add(sun, view.own(new T.HemisphereLight('#fff8f1', '#b1a6bd', 1.72)));
  const mist = new T.Fog('#a9b7d3');
  scene.fog = mist;
  const root = new T.Group(), actor = new T.Group(), travelerRoot = new T.Group();
  const footing = new T.Group();
  pieces.put(footing, 'post', '#a73740', [0, 0.025, 0], [0.84, 0.055, 0.84]);
  pieces.put(footing, 'circle', milk, [0, 0.061, 0], [0.68, 0.68, 0.45], true).rotation.x = TAU / 4;
  scene.add(root);
  const cells = new Map<number, T.Mesh>();
  const luggage: T.Group[] = [];
  const beacons: T.Group[] = [];
  const rainBells: T.Group[] = [];
  let lastWeather = -1;
  const links: { a: number; b: number; mesh: T.Mesh }[] = [];
  const points = new Map<number, T.Vector3>();
  const axis = new T.Vector3(0, 1, 0);
  const focus = new T.Vector3();
  const cameraOffset = new T.Vector3();
  const keyLight = view.own(new T.PointLight(0xffc986, 1.35, 3));
  scene.add(keyLight);
  let prev = '', size = 0, lastAt = -1, lastVisual = '';
  let travelerLoaded = false, travelerLoading = false, travelerFailed = false;
  let landmarkModel: T.Group | undefined, landmarkLoading = false, landmarkFailed = false;
  let memoryTreeLoading = false, memoryTreeFailed = false;
  const memoryTreeRoot = new T.Group();
  let texture: T.CanvasTexture | undefined;
  let moved = 0;
  const start = new T.Vector3();
  const local = new T.Vector3();
  const prop = (shape: Parameters<Pieces['put']>[1], color: string, p: Point, s: Point, light = false) =>
    pieces.put(root, shape, color, p, s, light);
  function loadTraveler() {
    if (travelerLoaded || travelerLoading || travelerFailed) return;
    travelerLoading = true;
    void loader.loadAsync(travelerUrl).then(({ scene: model }) => {
      ownModel(model);
      const bounds = new T.Box3().setFromObject(model);
      const modelSize = bounds.getSize(new T.Vector3());
      const center = bounds.getCenter(new T.Vector3());
      model.position.set(-center.x, -bounds.min.y, -center.z);
      model.traverse(object => {
        const mesh = object as T.Mesh;
        if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
      });
      travelerRoot.add(model);
      travelerRoot.scale.setScalar(1.45 / Math.max(0.1, modelSize.y));
      travelerLoaded = true;
      travelerLoading = false;
      prev = '';
      wake();
      view.invalidate();
    }).catch(() => {
      travelerLoading = false;
      travelerFailed = true;
    });
  }
  function loadLandmark() {
    if (landmarkModel || landmarkLoading || landmarkFailed) return;
    landmarkLoading = true;
    void loader.loadAsync(clocktowerUrl).then(({ scene: model }) => {
      ownModel(model);
      const bounds = new T.Box3().setFromObject(model);
      const height = bounds.max.y - bounds.min.y;
      const center = bounds.getCenter(new T.Vector3());
      model.position.set(-center.x, -bounds.min.y, -center.z);
      // The clocktower GLB is unpainted. Tint its stonework, cornices and roof in local space.
      model.traverse(object => {
        const mesh = object as T.Mesh;
        if (!mesh.isMesh) return;
        const positions = mesh.geometry.getAttribute('position');
        const colors = new Float32Array(positions.count * 3);
        const tint = new T.Color();
        for (let i = 0; i < positions.count; i++) {
          const y = (positions.getY(i) - bounds.min.y) / height;
          tint.set(y > 0.89 ? gold : y > 0.72 ? '#c9413a' : y > 0.66 || y < 0.13 ? blue : '#eead66');
          tint.toArray(colors, i * 3);
        }
        mesh.geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
        mesh.material = createSurface(view, 'npr', { vertexColors: true });
        mesh.castShadow = mesh.receiveShadow = true;
      });
      landmarkModel = new T.Group();
      landmarkModel.add(model);
      landmarkModel.scale.setScalar(1.92 / height);
      landmarkModel.position.y = 0.15;
      landmarkModel.rotation.y = -0.14;
      landmarkLoading = false;
      prev = '';
      wake();
      view.invalidate();
    }).catch(() => {
      landmarkLoading = false;
      landmarkFailed = true;
    });
  }
  function loadMemoryTree() {
    if (memoryTreeLoading || memoryTreeFailed || memoryTreeRoot.children.length) return;
    memoryTreeLoading = true;
    void loader.loadAsync(memoryTreeUrl).then(({ scene: model }) => {
      ownModel(model);
      const bounds = new T.Box3().setFromObject(model);
      const modelSize = bounds.getSize(new T.Vector3());
      const center = bounds.getCenter(new T.Vector3());
      model.position.set(model.position.x - center.x, model.position.y - bounds.min.y, model.position.z - center.z);
      model.traverse(object => {
        const mesh = object as T.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        }
      });
      memoryTreeRoot.add(model);
      memoryTreeRoot.scale.setScalar(1.64 / Math.max(0.1, modelSize.y));
      memoryTreeLoading = false;
      prev = '';
      wake();
      view.invalidate();
    }).catch(() => {
      memoryTreeLoading = false;
      memoryTreeFailed = true;
    });
  }
  function tree(p: Point, height: number, rng: () => number) {
    prop('post', '#4c3855', add(p, [0, height * 0.46, 0]), [0.16, height, 0.16]);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = (0.32 + rng() * 0.44) * height;
      prop('stone', ['#cc565f', '#ffad6e', '#f98168', '#e76569', '#ffbb75'][i % 5],
        add(p, [Math.cos(a) * height * 0.3, height * (0.89 + i * 0.072), Math.sin(a) * height * 0.25]),
        [r, r * 0.92, r]).rotation.y = a;
    }
  }
  function landmark(p: Point, theme: string) {
    if (theme === 'stone') {
      prop('box', '#6a6d88', add(p, [0, 0.5, 0]), [0.69, 1.15, 0.29]);
      prop('box', '#afb0af', add(p, [0, 0.12, 0]), [0.96, 0.22, 0.66]);
      prop('box', gold, add(p, [0, 0.63, 0.15]), [0.045, 0.41, 0.03], true);
      return;
    }
    if (theme === 'voice' || theme === 'school' || theme === 'exam' || theme === 'high') {
      for (const x of [-0.28, 0.28]) for (const z of [-0.21, 0.21])
        prop('box', blue, add(p, [x, 0.29, z]), [0.065, 0.6, 0.065]);
      prop('box', '#fdac6b', add(p, [0, 0.6, 0]), [0.72, 0.12, 0.61]);
      prop('box', '#c2664c', add(p, [0, 0.91, -0.26]), [0.72, 0.59, 0.1]);
      prop('box', milk, add(p, [0.02, 0.69, 0]), [0.45, 0.067, 0.31]).rotation.y = 0.29;
      return;
    }
    const tower = theme === 'debt' || theme === 'work';
    const h = tower ? 2.35 : 1.04;
    prop('box', tower ? blue : '#ffbd8b', add(p, [0, h * 0.5, 0]), [1.32, h, 0.91]);
    if (!tower) for (const side of [-1, 1])
      prop('box', '#cf4d4d', add(p, [side * 0.4, h + 0.18, 0]), [0.99, 0.15, 1.2]).rotation.z = -side * 0.49;
    for (let i = 0; i < (tower ? 4 : 1); i++) for (const side of [-1, 1])
      prop('box', '#ffe6a4', add(p, [side * 0.35, 0.47 + i * 0.5, 0.47]), [0.29, 0.33, 0.03], true);
  }
  function furniture(chair: boolean) {
    const group = new T.Group();
    const box = (color: string, p: Point, s: Point) => pieces.put(group, 'box', color, p, s);
    if (chair) {
      for (const side of [-1, 1]) {
        box(blue, [side * 0.25, 0.39, -0.23], [0.065, 0.78, 0.065]);
        box(blue, [side * 0.25, 0.18, 0.23], [0.065, 0.36, 0.065]);
      }
      box('#c85439', [0, 0.36, 0], [0.63, 0.09, 0.58]);
      box('#ffc070', [0, 0.74, -0.23], [0.63, 0.22, 0.08]);
    } else {
      box('#b25a44', [0, 0.28, 0], [0.66, 0.55, 0.66]);
      box('#ef9061', [0, 0.56, 0], [0.71, 0.12, 0.71]);
      box('#fff2be', [0, 0.315, 0], [0.115, 0.63, 0.72]);
      box('#ffcc88', [0, 0.315, 0], [0.72, 0.632, 0.09]);
      box('#fce6ba', [0.16, 0.25, 0.334], [0.16, 0.11, 0.02]);
    }
    root.add(group);
    luggage.push(group);
  }
  function rainBell() {
    prop('post', '#714a58', [0, 1.14, 1.03], [0.09, 2.24, 0.09]);
    prop('post', '#714a58', [2, 1.14, 1.03], [0.09, 2.24, 0.09]);
    prop('box', '#714a58', [1, 2.24, 1.03], [2.16, 0.14, 0.14]);
    for (let i = 0; i < 5; i++) {
      const bell = new T.Group();
      bell.position.set(0.2 + i * 0.4, 2.17, 1.03);
      pieces.put(bell, 'post', '#714a58', [0, -0.25 - (i % 2) * 0.1, 0],
        [0.025, 0.54 + (i % 2) * 0.2, 0.025]);
      const cup = pieces.put(bell, 'cone', i % 2 ? '#f9c998' : '#f4897b',
        [0, -0.64 - (i % 2) * 0.1, 0], [0.39, 0.4, 0.39], true);
      cup.rotation.z = Math.PI;
      pieces.put(bell, 'circle', '#fff0c9', [0, -0.84 - (i % 2) * 0.1, 0], [0.46, 0.46, 1], true);
      pieces.put(bell, 'sphere', '#fff0c9', [0, -0.78 - (i % 2) * 0.1, 0], [0.1, 0.1, 0.1], true);
      bell.position.y += (i % 2) * 0.1;
      root.add(bell);
      rainBells.push(bell);
    }
  }
  function traveler(game: Journey) {
    const year = game.page.chapter;
    if (travelerLoaded) actor.add(travelerRoot);
    else {
      const child = (shape: Parameters<Pieces['put']>[1], color: string, p: Point, s: Point) =>
        pieces.put(actor, shape, color, p, s);
      const coat = year < 9 ? '#e68c4c' : year < 13 ? '#3c7490' : year < 20 ? coral : '#727484';
      child('canopy', coat, [0, 0.35, 0], [0.39, 0.43, 0.39]);
      child('sphere', '#ffd1a2', [0, 0.63, 0], [0.39, 0.41, 0.4]);
      child('sphere', year >= 19 ? '#efe3cb' : '#332536', [0, 0.71, -0.04], [0.435, 0.39, 0.41]);
      for (const side of [-1, 1]) {
        child('post', blue, [side * 0.089, 0.102, 0], [0.085, 0.22, 0.085]);
        child('sphere', inkColor, [side * 0.075, 0.62, 0.181], [0.035, 0.048, 0.025]);
      }
      child('post', year >= 19 ? '#907b70' : '#483948', [0.16, 0.77, -0.065], [0.023, year >= 19 ? 0.67 : 0.91, 0.023]);
      child('cone', year >= 19 ? '#c5aa84' : coral, [0.14, 1.07, -0.08], [0.97, 0.32, 0.97]).rotation.z = 0.21;
      child('sphere', gold, [0.105, 1.232, -0.08], [0.082, 0.09, 0.082]);
    }
    actor.scale.setScalar(year <= 7 ? 0.52 + (year - 6) * 0.1 : year <= 10 ? 0.7 + (year - 8) * 0.08 :
      year <= 17 ? 0.92 : year <= 19 ? 0.86 : 0.77);
  }
  function scenery(game: Journey, rng: () => number) {
    size = 5;
    const tiles = ['#f4cc9a', '#f6d9a8', '#f1bc91', '#e5bd9e'];
    const avatarCell = 2;
    for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) {
      const at = (z + 2) * size + x + 2;
      const height = 0.12 * Math.round(Math.sin(x * 0.8 + z * 0.57 + game.page.chapter));
      const edge = Math.max(Math.abs(x), Math.abs(z)) === 2;
      prop('box', '#344b69', [x, height - 0.43, z], [0.96, 0.78, 0.96]);
      prop('box', tiles[Math.floor(rng() * tiles.length)], [x, height + 0.015, z], [0.98, 0.16, 0.98]);
      points.set(at, new T.Vector3(x, height + 0.1, z));
      if (edge && at !== avatarCell && rng() > 0.32) tree([x, height + 0.09, z], 0.75 + rng() * 0.38, rng);
      else if (!edge && rng() > 0.76) {
        prop('post', '#4a7777', [x, height + 0.3, z], [0.045, 0.36, 0.045]);
        prop('sphere', rng() > 0.5 ? coral : gold, [x, height + 0.51, z], [0.13, 0.15, 0.13], true);
      }
    }
    prop('stone', '#343d5b', [0, -1.15, 0], [3.8, 0.85, 3.8]);
    landmark([-2.85, 0.03, -1.6], game.chapter.id);
    tree([2.8, 0.02, -1.4], 1.38, rng);
    const home = points.get(avatarCell)!;
    prop('circle', gold, [home.x, home.y - 0.04, home.z], [0.72, 0.72, 1], true).rotation.x = TAU / 4;
    traveler(game);
    if (game.round.stage.mode === 'breath') rainBell();
    actor.position.copy(home);
    pieces.batch(root, new Set(cells.values()));
    root.add(actor);
  }
  function build(game: Journey) {
    for (const child of root.children) if (child instanceof T.InstancedMesh) view.release(child);
    root.clear(); actor.clear(); cells.clear(); links.length = 0; points.clear();
    lastAt = lastWeather = -1; luggage.length = beacons.length = rainBells.length = 0; lastVisual = '';
    sun.color.set('#fff0cb');
    scene.backgroundIntensity = 1;
    loadTraveler();
    if (['work', 'home', 'autumn', 'stone'].includes(game.chapter.id)) loadLandmark();
    if (game.page.id === 'stone-3') loadMemoryTree();
    const { map } = game.round;
    const rng = random(map.seed);
    const prism = map.mode === 'prism';
    const n = map.width;
    size = prism ? 6 : n;
    if (texture) view.release(texture);
    texture = view.own(horizon(map.seed, prism || game.page.chapter % 3 === 0));
    scene.background = texture;
    if (prism) {
      for (let i = 0; i < 16; i++) {
        cells.set(i, prop('sphere', milk, [0, 0, 0], [0.19, 0.19, 0.19], true));
        points.set(i, new T.Vector3());
        for (const axis of [1, 2, 4, 8]) if (!(i & axis))
          links.push({ a: i, b: i | axis, mesh: prop('post', teal, [0, 0, 0], [0.025, 1, 0.025], true) });
      }
      return;
    }
    if (!['island', 'carry', 'crossing'].includes(map.mode)) {
      scenery(game, rng);
      return;
    }
    const { walls, root: origin, target } = map.board!;
    const room = map.room?.board;
    const town = map.town;
    const palette = ['#49628a', '#526893', '#34506a', '#293f65'];
    for (let i = 0; i < walls.length; i++) {
      const x = i % n - (n - 1) / 2, z = Math.floor(i / n) - ((room?.height ?? n) - 1) / 2;
      const height = room || town ? 0 : 0.14 * Math.round(1.7 * Math.sin(x + z * 0.71 + game.current));
      const base = 1.3 + 1.05 * rng();
      if (town) {
        const p: Point = [x, 0, z];
        if (walls[i]) {
          if (!x || !z || rng() > 0.68) {
            prop('stone', '#314665', [x, -1.22, z], [1.1, 1.78, 1.14]);
            if (rng() < 0.43) tree([x, -0.32, z], 0.61, rng);
            else prop('stone', '#25948b', [x, -0.37, z], [0.75, 0.6, 0.73]);
          }
          continue;
        }
        points.set(i, new T.Vector3(x, 0.1, z));
        if (town.phase[i] >= 0) {
          const across = i % n % 2 === 0;
          const bridge = prop('box', gold, p, [0.99, 0.18, 0.74]);
          if (!across) bridge.rotation.y = Math.PI / 2;
          cells.set(i, bridge);
          for (const side of [-1, 1]) prop('post', town.phase[i] ? teal : gold,
            [x + (across ? 0 : side * 0.4), -0.08, z + (across ? side * 0.4 : 0)], [0.09, 0.44, 0.09], true);
        } else {
          prop('box', '#436783', [x, -base / 2 - 0.09, z], [0.95, base, 0.95]);
          prop('box', '#ffe2ad', p, [0.97, 0.18, 0.97]);
          const index = town.lights.indexOf(i);
          if (index >= 0 || i === target) {
            const marker = new T.Group();
            beacons[index >= 0 ? index : town.stops.length] = marker;
            marker.position.set(x, 0, z);
            pieces.put(marker, 'post', '#513855', [0, 0.11, 0], [0.98, 0.05, 0.98]);
            pieces.put(marker, 'circle', gold, [0, 0.15, 0], [0.89, 0.89, 1], true).rotation.x = Math.PI / 2;
            if (i === target) {
              pieces.put(marker, 'circle', milk, [0, 0.65, 0], [0.9, 1.25, 1], true);
            } else if (index === 0 && ['work', 'home', 'autumn', 'stone'].includes(game.chapter.id)) {
              if (landmarkModel) {
                marker.add(landmarkModel);
              } else {
                pieces.put(marker, 'box', blue, [0, 0.56, 0], [0.88, 1.05, 0.72]);
                for (let floor = 0; floor < 3; floor++) for (const side of [-1, 1])
                  pieces.put(marker, 'box', '#ffe6a4', [side * 0.22, 0.28 + floor * 0.29, 0.37],
                    [0.14, 0.12, 0.025], true);
              }
            } else {
              pieces.put(marker, 'stone', '#ff5041', [0, 0.67, 0], [0.57, 0.87, 0.57], true);
              pieces.put(marker, 'box', milk, [0, 0.68, 0], [0.61, 0.1, 0.61], true);
              pieces.put(marker, 'post', gold, [0, 1.12, 0], [0.13, 0.22, 0.13]);
            }
            root.add(marker);
          }
        }
        continue;
      }
      prop('box', palette[i % 4], [x, height - base * 0.5 - 0.12, z], [0.985, base, 0.985]);
      prop('stone', palette[(i + 1) % 4], [x, height - base - 0.09, z], [1.18, 1.04, 1.17]);
      if (walls[i]) {
        if (room) {
          const h = i < n ? 0.85 : i >= walls.length - n ? 0.15 : 0.42;
          prop('box', '#366574', [x, h / 2 - 0.1, z], [0.99, h, 0.99]);
          prop('box', '#478b89', [x, h - 0.08, z], [0.993, 0.08, 0.993]);
          if (i < n && i % 2) {
            prop('post', '#3e4764', [x, h + 0.31, z], [0.06, 0.8, 0.06]);
            prop('sphere', milk, [x, h + 0.73, z], [0.35, 0.41, 0.35], true);
          }
          continue;
        }
        prop('box', '#3e8783', [x, height, z], [1, 0.2, 1]);
        tree([x, height, z], 0.68, rng);
        continue;
      }
      points.set(i, new T.Vector3(x, height + 0.1, z));
      if (room) {
        const tile = map.room!.tiles[i];
        const floor = prop('box', (i % n + Math.floor(i / n)) % 2 ? '#eeb684' : '#ffdcab',
          [x, height, z], [0.977, 0.2, 0.977]);
        if ('~O='.includes(tile) || arrows.includes(tile)) {
          floor.material = pieces.tile(tile);
          cells.set(i, floor);
          if (tile === 'O') for (const dx of [-0.43, 0.43]) {
            prop('post', '#845c92', [x + dx, 0.24, z], [0.057, 0.34, 0.057]);
            prop('stone', '#ffa8bf', [x + dx, 0.44, z], [0.13, 0.19, 0.13], true);
          }
          if (tile === '=') for (const dz of [-0.45, 0.45])
            prop('box', '#8f5449', [x, 0.15, z + dz], [0.98, 0.11, 0.055]);
        }
        if (room.goals.includes(i)) {
          cells.set(i, floor);
          prop('circle', gold, [x, 0.13, z], [0.86, 0.86, 1], true).rotation.x = TAU / 4;
          prop('box', milk, [x, 0.11, z], [0.27, 0.02, 0.27], true).rotation.y = TAU / 8;
        }
        continue;
      }
      cells.set(i, prop('box', '#ad9186', [x, height, z], [0.977, 0.2, 0.977]));
      if (target === i) {
        prop('circle', gold, [x, height + 0.64, z], [0.88, 1.17, 0.87], true);
        prop('sphere', milk, [x, height + 0.64, z], [0.18, 0.18, 0.18], true);
      } else if (i === origin) prop('circle', gold, [x, height + 0.12, z], [0.76, 0.76, 0.76], true).rotation.x = TAU / 4;
      else prop('box', milk, [x, height + 0.106, z], [0.13, 0.02, 0.13], true).rotation.y = TAU / 8;
    }
    if (room) for (const _ of room.goals) furniture(['voice', 'autumn'].includes(game.chapter.id));
    for (const side of [-1, 1]) {
      const p: Point = [side * (n * 0.5 + 0.16), -0.24, -n * 0.5 + 0.2];
      prop('stone', '#455474', add(p, [0, -0.72, 0]), [2.28, 1.8, 2.21]);
      if (side > 0) {
        if (game.page.id === 'stone-3' && memoryTreeRoot.children.length) {
          memoryTreeRoot.position.set(...p);
          root.add(memoryTreeRoot);
        } else tree(p, 1.64, rng);
      }
      else landmark(p, game.chapter.id);
      for (let i = 0; i < 22; i++) {
        const z = (rng() - 0.5) * n;
        const x = side * (n * 0.51 + rng() * 0.32);
        prop('stone', ['#2b8a80', '#386e81', '#54afa0'][i % 3], [x, -0.14, z], [0.57, 0.62, 0.7]);
        prop('sphere', i % 2 ? gold : coral, [x, 0.18, z], [0.096, 0.12, 0.096]);
      }
    }
    traveler(game);
    pieces.batch(root, new Set(cells.values()));
    root.add(actor, footing);
  }
  function draw(game: Journey, t: number) {
    const { stage: s, map } = game.round;
    const spatialMode = s.mode === 'island' || s.mode === 'prism' || s.mode === 'carry' || s.mode === 'crossing';
    const id = `${game.page.id}:${s.mode}:${map.rank}:${map.seed}:${map.room?.layout ?? ''}`;
    const viewYaw = game.cameraYaw;
    if (prev !== id) { build(game); prev = id; }
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const prism = s.mode === 'prism';
    const diagonal = Math.sin(2 * (viewYaw - Math.atan2(0.09, 0.88))) ** 2;
    const margin = spatialMode && !prism ? 1 + 0.14 * diagonal : 1;
    const distance = (size + 2.7) * Math.max(1.78, 1.51 / aspect) * margin;
    // The camera retreats in portrait. Keep haze behind the board rather than in front of it.
    mist.near = distance + 0.08 * size;
    mist.far = distance + 1.85 * size;
    if (texture) {
      const ratio = aspect / 1.5;
      texture.repeat.set(Math.min(1, ratio), Math.min(1, 1 / ratio));
      texture.offset.set((1 - texture.repeat.x) / 2, (1 - texture.repeat.y) / 2);
    }
    focus.set(0, prism ? 0 : spatialMode ? -0.35 : 0.12, 0);
    cameraOffset.set(prism ? 0.35 : spatialMode ? -0.09 : -0.3,
      prism ? 0.32 : spatialMode ? map.town ? 1.62 : map.room ? 1.31 : 0.98 : 1.36, 0.88)
      .normalize().multiplyScalar(distance).applyAxisAngle(axis, viewYaw);
    camera.position.copy(focus).add(cameraOffset);
    camera.lookAt(focus);
    camera.fov = 37;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const moving = spatialMode && (s.mode === 'prism' || (!game.driver && !game.settings.reduceMotion &&
      (lastAt !== s.at || t - moved < 0.24)));
    const visual = spatialMode
      ? `${id}:${canvas.clientWidth}x${canvas.clientHeight}:${viewYaw}:${s.mode}:${moving ? Math.round(t * 30) : ''}:${s.mode === 'crossing'
        ? `${s.at}:${s.weather}:${s.found}`
        : s.mode === 'carry' ? `${s.at}:${s.boxes.join(',')}`
        : s.mode === 'prism' ? `${s.at}:${s.lights.join(',')}`
        : `${s.at}:${s.path.join(',')}`}`
      : `${id}:${canvas.clientWidth}x${canvas.clientHeight}:${viewYaw}:${s.mode === 'breath'
        ? `${Math.round(t * 30)}:${s.beats}` : ''}`;
    if (visual === lastVisual) return;
    lastVisual = visual;
    if (!spatialMode) {
      keyLight.position.set(0, 1.7, 0.4);
      if (s.mode === 'breath') {
        const beat = rhythmBeat(map, game.round.tick);
        rainBells.forEach((bell, i) => {
          const ring = Math.exp(-Math.abs(beat.phase - beat.beat.phase) * 8);
          bell.rotation.z = Math.sin(t * 2.1 + i * 0.74) * (0.035 + ring * 0.11);
          bell.rotation.x = Math.cos(t * 1.7 + i) * 0.035;
        });
      }
      view.invalidate();
      return;
    }
    const weather = s.mode === 'crossing' ? s.weather : 0;
    if (lastWeather !== weather) {
      lastWeather = weather;
      sun.color.set(weather ? '#9adfff' : '#fff0cb');
      scene.backgroundIntensity = weather ? 0.53 : 1;
      if (map.town) for (const [i, mesh] of cells) {
        const rain = map.town.phase[i];
        const open = rain === weather;
        mesh.position.y = open ? 0 : -0.45;
        mesh.scale.x = open ? 0.99 : 0.72;
        mesh.material = pieces.tile(rain ? 'rain' : 'sun', open);
      }
    }
    if (s.mode === 'prism') {
      for (const [i, mesh] of cells) {
        const p = points.get(i)!.set(...project4(i, t));
        mesh.position.copy(p);
        mesh.scale.setScalar(i === s.at ? 0.36 : i === s.lights[0] ? 0.31 + Math.sin(t * 5) * 0.055 : 0.14);
        mesh.material = pieces.surface(i === s.at ? milk : i === s.lights[0] ? coral : teal, true);
      }
      for (const { a, b, mesh } of links) {
        const from = points.get(a)!, to = points.get(b)!;
        mesh.position.lerpVectors(from, to, 0.5);
        mesh.scale.y = from.distanceTo(to);
        mesh.quaternion.setFromUnitVectors(axis, local.subVectors(to, from).normalize());
        const adjacent = a === s.at || b === s.at;
        mesh.material = pieces.surface(adjacent ? gold : b - a === 8 ? '#715385' : blue, adjacent);
      }
    } else {
      if (s.mode === 'crossing') {
        beacons.forEach((marker, i) => marker.visible = i === s.found);
      } else if (s.mode === 'carry') {
        const room = map.room!, open = bridgeOpen(room, s.boxes);
        for (const i of room.board.goals)
          cells.get(i)!.material = pieces.surface(s.boxes.includes(i) ? '#58dfb5' : '#764956');
        for (const i of room.bridges) {
          const deck = cells.get(i)!;
          deck.material = pieces.tile('=', open);
          deck.position.y = open ? 0 : -0.18;
        }
        s.boxes.forEach((cell, i) => luggage[i].position.copy(points.get(cell)!));
      } else for (const [i, mesh] of cells)
          mesh.material = pieces.surface(s.path.includes(i) ? '#4e9f99' : i === map.board!.target ? '#ed8968' : '#f6c995');
      if (lastAt !== s.at) {
        start.copy(lastAt < 0 ? points.get(s.at)! : actor.position);
        moved = t; lastAt = s.at;
      }
      const k = game.driver || game.settings.reduceMotion ? 1 : Math.min(1, Math.max(0, (t - moved) * 5.2));
      actor.position.lerpVectors(start, points.get(s.at)!, k);
      footing.position.copy(actor.position);
      actor.position.y += Math.sin(k * Math.PI) * 0.24;
    }
    keyLight.position.copy(points.get(s.at)!);
    keyLight.position.y += 0.85;
    view.invalidate();
  }
  function pick(x: number, y: number) {
    let best = -1, distance = Infinity;
    for (const [i, p] of points) {
      const ndc = local.copy(p).project(camera);
      const d = Math.hypot((ndc.x + 1) * canvas.clientWidth / 2 - x, (1 - ndc.y) * canvas.clientHeight / 2 - y);
      if (d < distance && d < Math.min(canvas.clientWidth, canvas.clientHeight) / size * 0.58) {
        best = i; distance = d;
      }
    }
    return best;
  }
  function projection() {
    const tiles = Array.from(points, ([cell, p]) => {
      const ndc = local.copy(p).project(camera);
      return { cell, x: (ndc.x + 1) / 2, y: (1 - ndc.y) / 2 };
    });
    return {
      tiles,
      inFrame: tiles.length > 0 && tiles.every(({ x, y }) => x > 0.02 && x < 0.98 && y > 0.05 && y < 0.95),
      traveler: travelerLoaded && travelerRoot.parent === actor && actor.parent === root,
      clocktower: !!landmarkModel?.parent?.visible && landmarkModel.parent.parent === root,
      memoryTree: memoryTreeRoot.parent === root
    };
  }
  return { view, draw, pick, projection };
}
const inkColor = '#1f2339';
