import * as T from 'three/webgpu';
import { GameObject } from '../engine/core/GameObject';
import { createSurface, Node3D, RenderSystem3D, Shading, SurfaceOptions } from '../engine/3d';
import { createSky, randomStream } from './coastSky';

const tau = Math.PI * 2;

function sea(view: RenderSystem3D) {
  const grid = view.own(new T.PlaneGeometry(200, 200, 116, 116));
  grid.rotateX(-Math.PI / 2);
  const positions = grid.getAttribute('position');
  const colors = [];
  const lagoon = new T.Color('#48ecce'), deep = new T.Color('#1268ac');
  for (let i = 0; i < positions.count; i++) {
    // Concentrate vertices around the coast, leaving the horizon inexpensive.
    const x = positions.getX(i) * Math.abs(positions.getX(i)) / 100;
    const z = positions.getZ(i) * Math.abs(positions.getZ(i)) / 100;
    const wave = Math.sin(x * 2 + z * 5) + Math.sin(x * 1.2 - z * 3.5);
    positions.setXYZ(i, x, wave * 0.014, z);
    const t = T.MathUtils.smoothstep(Math.hypot(x * 0.85, z) + wave * 0.65, 4, 16);
    colors.push(...lagoon.clone().lerp(deep, t).multiplyScalar(1 + wave * 0.065).toArray());
  }
  grid.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  grid.computeVertexNormals();
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < pixels.length / 4; i++) {
    const u = i % 128 * tau / 128, v = Math.floor(i / 128) * tau / 128;
    const wind = 2 * Math.sin(3 * u + 5 * v) + Math.sin(8 * u - 7 * v);
    const ripple = Math.cos(5 * u + 19 * v + wind);
    pixels.set([128 + 8 * Math.sin(4 * u + 5 * v + wind),
      128 + 16 * ripple + 11 * Math.cos(u - 9 * v + wind), 252, 255], i * 4);
  }
  const normals = view.own(new T.DataTexture(pixels, 128, 128));
  normals.wrapS = normals.wrapT = T.RepeatWrapping;
  normals.magFilter = T.LinearFilter;
  normals.minFilter = T.LinearMipmapLinearFilter;
  normals.generateMipmaps = normals.needsUpdate = true;
  normals.repeat.set(31, 31);
  const npr = createSurface(view, 'npr', { vertexColors: true });
  const pbr = createSurface(view, 'pbr', {
    color: 0x7799aa, vertexColors: true, roughness: 0.19, metalness: 0.38, normalMap: normals
  });
  const ocean = new T.Mesh(grid, npr);
  ocean.receiveShadow = true;
  view.scene.add(ocean);
  return (style: Shading) => { ocean.material = style === 'npr' ? npr : pbr; };
}

export function createCoast(view: RenderSystem3D) {
  const sky = createSky(view);
  const ocean = sea(view);
  const random = randomStream(947);
  const island = new GameObject('Tidewatch').addComponent(Node3D);
  const sun = view.own(new T.DirectionalLight());
  const ambient = view.own(new T.HemisphereLight(0xe4f9ff, 0xd3b690));
  sun.castShadow = true;
  sun.shadow.autoUpdate = false;
  sun.shadow.mapSize.setScalar(1024);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 12, bottom: -10, near: 1, far: 50 });
  sun.shadow.normalBias = 0.024;
  sun.shadow.bias = -0.0003;
  sun.shadow.camera.updateProjectionMatrix();
  view.renderer.shadowMap.enabled = true;
  view.renderer.shadowMap.type = T.PCFShadowMap;
  view.scene.add(sun, ambient);

  const shapes = {
    block: new T.BoxGeometry(),
    rock: new T.DodecahedronGeometry(1),
    crag: new T.IcosahedronGeometry(1),
    pine: new T.ConeGeometry(1, 1, 8),
    roof: new T.ConeGeometry(1, 1, 24),
    column: new T.CylinderGeometry(1, 1, 1, 24),
    pole: new T.CylinderGeometry(1, 1, 1, 7),
    tower: new T.CylinderGeometry(0.93, 1, 1, 32),
    ridge: new T.CylinderGeometry(1, 1, 1, 3),
    ripple: new T.CircleGeometry(1, 10).rotateX(-Math.PI / 2)
  };
  Object.values(shapes).forEach(shape => view.own(shape));
  type Shape = keyof typeof shapes;
  type Batch = { shape: Shape; surface: SurfaceOptions; matrices: T.Matrix4[]; colors: T.Color[] };
  const batches = new Map<string, Batch>();
  const temp = new T.Object3D();
  const iron = { metalness: 0.74, roughness: 0.27 };
  const glass = { emissive: 0xff961e, emissiveIntensity: 1.6, roughness: 0.16 };
  function place(shape: Shape, color: number, x: number, y: number, z: number,
    sx: number, sy: number, sz: number, ry = 0, rz = 0, rx = 0, surface: SurfaceOptions = {}) {
    const key = `${shape}/${surface === iron ? 'metal' : surface === glass ? 'light' : 'matte'}`;
    let batch = batches.get(key);
    if (!batch) {
      batch = { shape, surface, matrices: [], colors: [] };
      batches.set(key, batch);
    }
    temp.position.set(x, y, z);
    temp.scale.set(sx, sy, sz);
    temp.rotation.set(rx, ry, rz, 'YXZ');
    temp.updateMatrix();
    batch.matrices.push(temp.matrix.clone());
    batch.colors.push(new T.Color(color));
  }

  // Basalt shelves with a grass cap, loose boulders and breaking foam.
  const basalt = [0x42526a, 0x647182, 0x766f78, 0x535468, 0x8b8687];
  const wood = 0x935439, dark = 0x25354a, cream = 0xfff6cf, red = 0xe8422c;
  place('column', 0x67697a, 0, 0.78, 0, 5.4, 2.15, 4.2);
  place('column', 0x95bf40, 0, 1.85, 0, 5.18, 0.3, 4.05);
  for (let i = 0; i < 56; i++) {
    const a = i * tau / 56;
    const x = Math.sin(a), z = Math.cos(a);
    const s = 0.54 + random() * 0.78;
    place('rock', basalt[i % 5], 5.16 * x, 0.58, 4 * z, s, 1.2 + random() * 0.48, s, a, random() * 0.6);
    place('crag', basalt[(i + 2) % 5], 6.08 * x, 0.02, 4.94 * z, s * 0.72, s * 0.77, s, a);
    place('rock', i % 3 ? 0x86bc37 : 0x679b38, 4.85 * x, 1.84, 3.73 * z, s * 0.7, 0.28, s * 0.73, a);
    place('ripple', 0xc1fff2, 6.12 * x, 0.044, 5 * z, s, 1, 0.4, a);
  }
  for (let i = 0; i < 750; i++) {
    const a = random() * tau, r = 5 + 32 * random();
    place('ripple', i % 5 ? 0x73e5f4 : 0xffffff, Math.cos(a) * r, 0.04, Math.sin(a) * r,
      0.075 + random() * 0.54, 1, 0.014 + random() * 0.034, 0.46);
  }
  for (let i = 0; i < 45; i++) {
    const a = random() * tau, r = 31 + random() * 39;
    const s = 1 + random() * 5;
    place('rock', 0x467597, Math.cos(a) * r, -1, Math.sin(a) * r, 1.8 * s, 0.96 * s, s, a);
  }

  // Tapered lighthouse, lookout gallery, lantern, roof and weather vane.
  const tx = -1.07, tz = -0.55;
  function ring(radius: number, y: number, height: number, color: number, surface?: SurfaceOptions) {
    place('column', color, tx, y, tz, radius, height, radius, 0, 0, 0, surface);
  }
  for (let i = 0; i < 5; i++) {
    const radius = 1.28 * Math.pow(0.93, i);
    place('tower', i % 2 ? red : cream, tx, 2.65 + 1.08 * i, tz, radius, 1.08, radius);
    if (i > 0) {
      const a = i % 2 ? 0.44 : 1.43;
      const x = tx + Math.sin(a) * radius * 0.96, z = tz + Math.cos(a) * radius * 0.96;
      place('block', dark, x, 2.65 + 1.08 * i, z, 0.33, 0.53, 0.105, a);
      place('block', 0x9ad2de, x, 2.65 + 1.08 * i, z, 0.19, 0.36, 0.12, a);
    }
  }
  ring(1.42, 2.18, 0.36, 0x555769);
  ring(1.07, 7.5, 0.2, dark, iron);
  ring(1.33, 7.68, 0.16, dark, iron);
  ring(1.31, 7.78, 0.055, cream);
  ring(0.79, 7.99, 0.41, red);
  ring(0.72, 8.57, 0.82, 0xffcd65, glass);
  ring(0.91, 9.02, 0.12, dark, iron);
  place('roof', red, tx, 9.4, tz, 1, 0.72, 1);
  ring(0.07, 9.92, 0.76, dark, iron);
  place('block', red, tx + 0.34, 10.12, tz, 0.7, 0.27, 0.055);
  for (let i = 0; i < 16; i++) {
    const a = tau * i / 16;
    const x = Math.sin(a), z = Math.cos(a);
    place('pole', dark, tx + x * 1.22, 8.04, tz + z * 1.22, 0.025, 0.51, 0.025, 0, 0, 0, iron);
    for (const y of [8.06, 8.29]) {
      place('block', dark, tx + x * 1.2, y, tz + z * 1.2, 0.51, 0.039, 0.039, a, 0, 0, iron);
    }
    if (i % 2 === 0) place('pole', dark, tx + x * 0.72, 8.56, tz + z * 0.72, 0.05, 0.89, 0.05);
  }
  place('block', dark, tx, 2.91, 0.7, 0.72, 1.43, 0.12);
  place('block', 0x16828c, tx, 2.85, 0.78, 0.54, 1.18, 0.08);
  place('block', 0xffc43a, tx + 0.16, 2.83, 0.84, 0.08, 0.08, 0.08);

  // The keeper's cottage and tiled roof.
  const cx = 1.73;
  place('block', 0xffd792, cx, 2.87, 0, 2.62, 1.78, 2.2);
  place('ridge', cream, cx, 4.02, 0, 1.25, 2.62, 0.59, 0, Math.PI / 2, -Math.PI / 2);
  for (const side of [-1, 1]) {
    place('block', 0x923735, cx, 4, side * 0.68, 3, 0.17, 1.69, 0, 0, side * 0.56);
    for (let i = 0; i < 8; i++) {
      place('block', i % 2 ? red : 0xec5931, cx, 4.48 - i * 0.111, side * (i * 0.176 + 0.09),
        3.09, 0.09, 0.25, 0, 0, side * 0.49);
    }
  }
  place('block', 0x904536, 2.43, 4.4, -0.34, 0.41, 1.24, 0.42);
  place('block', dark, 2.43, 5.02, -0.34, 0.54, 0.16, 0.54);
  place('block', dark, 1.18, 2.71, 1.14, 0.67, 1.42, 0.13);
  place('block', 0x187c7b, 1.18, 2.65, 1.22, 0.49, 1.29, 0.08);
  for (const [x, z, a] of [[2.35, 1.14, 0], [3.07, -0.39, Math.PI / 2], [3.07, 0.51, Math.PI / 2]]) {
    place('block', dark, x, 2.99, z, 0.68, 0.79, 0.12, a);
    place('block', 0xffce61, x, 2.99, z, 0.56, 0.65, 0.14, a, 0, 0, glass);
    place('block', dark, x, 2.99, z, 0.06, 0.7, 0.17, a);
    place('block', dark, x, 2.99, z, 0.65, 0.06, 0.17, a);
  }

  for (const [x, z, h] of [[-3.3, -1.8, 3.8], [-3.85, -0.5, 2.8], [-3.75, 0.75, 1.9],
    [-2.95, 1.37, 2.3], [3.9, -0.65, 3.45], [3.1, -2.14, 2.8], [4.2, 0.76, 2.3],
    [3.6, 1.8, 1.65], [-0.18, -2.78, 2.75], [1.18, -2.75, 3.4], [-2.2, -2.4, 2.15]]) {
    place('pole', wood, x, 2 + h * 0.19, z, 0.1, h * 0.4, 0.1);
    [0x145c53, 0x16836a, 0x51a851].forEach((color, j) => {
      const r = h * (0.25 - j * 0.044);
      place('pine', color, x, 2 + h * (0.42 + j * 0.19), z, r, h * 0.5, r, random());
    });
  }
  for (let i = 0; i < 260; i++) {
    const x = random() * 10 - 5, z = random() * 8 - 4;
    if ((x / 5) ** 2 + (z / 4) ** 2 > 1 || (z > 1 && Math.abs(x - 1) < 0.81)) continue;
    place('pine', i % 2 ? 0xb7dc43 : 0x6da930, x, 2.11, z, 0.075, 0.33, 0.075, 0, random() - 0.5);
    if (i % 3 === 0) place('crag', i % 2 ? 0xffad16 : 0xffffec, x, 2.29, z, 0.078, 0.062, 0.078);
  }
  for (let i = 0; i < 8; i++) {
    place('rock', 0xe4bc72, 1.1 - i * 0.27, 2, 1.6 + Math.sin(i * 0.44) * 0.52, 0.4, 0.065, 0.32);
  }
  for (let i = 0; i < 21; i++) {
    const y = Math.max(0.61, 2.16 - Math.max(0, i - 7) * 0.155);
    const z = 2.29 + i * 0.278;
    place('block', i % 2 ? 0xbe7148 : 0xd58c50, 1.26, y, z, 1.49, 0.16, 0.267);
    if (i % 4 === 0) for (const x of [0.53, 1.99]) {
      place('pole', 0x673e37, x, y * 0.5, z, 0.095, y + 0.88, 0.095);
      place('pole', cream, x, y + 0.29, z, 0.105, 0.084, 0.105);
    }
  }
  // Small sailboat at the end of the jetty.
  const boatX = 6, boatZ = 4.62;
  place('rock', red, boatX, 0.23, boatZ, 1.52, 0.39, 0.65, 0.15);
  place('rock', cream, boatX, 0.38, boatZ, 1.51, 0.21, 0.68, 0.15);
  place('pole', wood, boatX, 1.84, boatZ, 0.04, 2.93, 0.04);
  place('block', red, boatX + 0.23, 3.2, boatZ, 0.48, 0.19, 0.035, 0.15);
  const sail = view.own(new T.BufferGeometry());
  sail.setAttribute('position', new T.Float32BufferAttribute([
    -1.2, 0.77, 0, -0.08, 0.77, 0, -0.08, 3.07, 0,
    0.08, 0.78, 0, 1.04, 0.78, 0, 0.08, 2.64, 0
  ], 3));
  sail.setAttribute('color', new T.Float32BufferAttribute([
    1, 0.93, 0.65, 1, 0.93, 0.65, 1, 1, 1, 1, 0.13, 0.04, 1, 0.12, 0.02, 1, 0.43, 0.16
  ], 3));
  sail.computeVertexNormals();
  const cloth = new T.Mesh(sail, view.own(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })));
  cloth.position.set(boatX, 0, boatZ);
  cloth.rotation.y = 0.15;
  island.add(cloth);

  const switches = Array.from(batches.values(), batch => {
    const npr = createSurface(view, 'npr', batch.surface);
    const pbr = createSurface(view, 'pbr', batch.shape === 'ripple' ? { color: 0x75899d } : batch.surface);
    const mesh = view.own(new T.InstancedMesh(shapes[batch.shape], npr, batch.matrices.length));
    batch.matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, batch.colors[i]);
    });
    mesh.castShadow = mesh.receiveShadow = batch.shape !== 'ripple';
    island.add(mesh);
    return (style: Shading) => { mesh.material = style === 'npr' ? npr : pbr; };
  });
  const fog = new T.Fog(0xbcebf8, 30, 85);
  view.scene.fog = fog;
  view.scene.onBeforeRender = () => {
    fog.near = view.camera.position.length() + 4;
    fog.far = fog.near + 55;
  };
  return (style: Shading) => {
    const day = style === 'npr';
    sky(style);
    ocean(style);
    switches.forEach(change => change(style));
    fog.color.set(day ? 0xbcebf8 : 0xf6ad86);
    ambient.intensity = day ? 1.78 : 0.85;
    sun.position.set(day ? 7 : -14, day ? 15 : 6, day ? 9 : -7);
    sun.color.set(day ? 0xfff3d3 : 0xffb776);
    sun.intensity = day ? 2.21 : 4.1;
    sun.shadow.needsUpdate = true;
    view.renderer.toneMapping = day ? T.NoToneMapping : T.ACESFilmicToneMapping;
    view.renderer.toneMappingExposure = 1.15;
    view.invalidate();
  };
}
