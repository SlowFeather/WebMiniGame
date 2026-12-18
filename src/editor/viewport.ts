import { Box3, Box3Helper, GridHelper, Object3D, Raycaster, Vector2, Vector3 } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { Command, SceneRuntime } from '../engine/3d/scene';
import type { XYZ } from '../engine/3d/Physics3D';

const el = (id: string) => document.getElementById(id)!;
const pressed = (id: string, on: boolean) => el(id).setAttribute('aria-pressed', String(on));

export function viewport(runtime: SceneRuntime, run: (cmd: Command) => Promise<boolean>) {
  const { view } = runtime;
  const { scene, camera, invalidate } = view;
  const canvas = el('world') as HTMLCanvasElement;
  const controls = view.own(new OrbitControls(camera, canvas));
  controls.minDistance = 0.4;
  controls.maxDistance = 200;
  controls.addEventListener('change', invalidate);
  const transform = view.own(new TransformControls(camera, canvas));
  transform.setSize(0.83);
  transform.addEventListener('change', invalidate);
  transform.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
  const grid = view.own(new GridHelper(80, 80, 0x829194, 0x798694));
  grid.material.transparent = true;
  grid.material.opacity = 0.38;
  grid.position.y = -0.94;
  const bounds = new Box3();
  const outline = view.own(new Box3Helper(bounds, 0x6affd1));
  outline.visible = false;
  scene.add(grid, transform.getHelper(), outline);
  const tools = ['select', 'translate', 'rotate', 'scale'] as const;
  let tool: typeof tools[number] = 'select';
  let lastCamera = '';
  let snapped = false;
  let dragged = false;
  let start: Vector2 | undefined;
  function home(fit = true) {
    const lens = runtime.export().camera;
    lastCamera = JSON.stringify(lens);
    controls.target.set(...lens.target);
    camera.position.set(...lens.position);
    const framing = fit ? Math.max(1.05, 1.26 / camera.aspect) : 1;
    camera.position.sub(controls.target).multiplyScalar(framing).add(controls.target);
    controls.update();
    invalidate();
  }
  function refresh() {
    if (JSON.stringify(runtime.export().camera) !== lastCamera) home(!lastCamera);
    const id = runtime.selected;
    const node = id && runtime.getNode(id);
    transform.detach();
    outline.visible = false;
    if (node && node.gameObject.isActiveInHierarchy() && runtime.state === 'edit') {
      if (tool !== 'select') {
        transform.setMode(tool);
        transform.attach(node.group);
      } else {
        bounds.setFromObject(node.group);
        outline.visible = !bounds.isEmpty();
      }
    }
    for (const id of tools) pressed(id, tool === id);
    (el('focus') as HTMLButtonElement).disabled = !node;
    invalidate();
  }
  transform.addEventListener('mouseDown', () => { dragged = true; });
  transform.addEventListener('mouseUp', () => {
    const id = runtime.selected;
    if (!id || !transform.object) return;
    const { position, rotation, scale } = transform.object;
    const patch = {
      position: position.toArray(), rotation: [rotation.x, rotation.y, rotation.z] as XYZ,
      scale: scale.toArray().map(n => Math.max(0.0001, n)) as XYZ
    };
    // Defer detachment until TransformControls has released pointer capture.
    void run({ op: 'object.update', id, patch }).then(ok => {
      if (ok) return;
      const original = runtime.inspect(id).spec;
      position.fromArray(original.position ?? [0, 0, 0]);
      rotation.fromArray(original.rotation ?? [0, 0, 0]);
      scale.fromArray(original.scale ?? [1, 1, 1]);
      invalidate();
    });
  });
  const ray = new Raycaster();
  canvas.addEventListener('pointerdown', event => {
    dragged = false;
    start = event.isPrimary && event.button === 0 ? new Vector2(event.clientX, event.clientY) : undefined;
  }, true);
  canvas.addEventListener('pointerup', event => {
    if (dragged || !start || start.distanceTo(new Vector2(event.clientX, event.clientY)) > 4) return;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2), camera);
    const pickable: Object3D[] = [];
    for (const child of scene.children) {
      if (child.userData.sceneId) child.traverseVisible(o => {
        if ('isMesh' in o) pickable.push(o);
      });
    }
    let picked: Object3D | null = ray.intersectObjects(pickable, false)[0]?.object ?? null;
    while (picked && !picked.userData.sceneId) picked = picked.parent;
    const id = picked?.userData.sceneId;
    void run({ op: 'editor.select', id: id && !id.includes('/') ? id : null });
  });
  for (const name of tools) el(name).onclick = () => run({ op: 'editor.viewport', options: { tool: name } });
  el('grid').onclick = () => run({ op: 'editor.viewport', options: { grid: !grid.visible } });
  el('snap').onclick = () => run({ op: 'editor.viewport', options: { snap: !snapped } });
  el('home').onclick = () => run({ op: 'editor.viewport', options: { frame: 'home' } });
  el('focus').onclick = () => run({ op: 'editor.viewport', options: { frame: 'selection' } });
  function focus() {
    if (!runtime.selected) throw new Error('Select an object before framing');
    const group = runtime.getNode(runtime.selected)!.group;
    const box = new Box3().setFromObject(group);
    const direction = camera.position.clone().sub(controls.target).normalize();
    if (box.isEmpty()) group.getWorldPosition(controls.target);
    else box.getCenter(controls.target);
    const size = Math.max(1, box.getSize(new Vector3()).length());
    camera.position.copy(controls.target).addScaledVector(direction, size * 1.5 / Math.min(1, camera.aspect));
    controls.update();
    invalidate();
  }
  const disconnect = runtime.connectViewport(options => {
    if (options.frame === 'selection') focus();
    if (options.frame === 'home') home();
    tool = options.tool ?? tool;
    grid.visible = options.grid ?? grid.visible;
    snapped = options.snap ?? snapped;
    pressed('grid', grid.visible);
    pressed('snap', snapped);
    transform.setTranslationSnap(snapped ? 0.25 : null);
    transform.setRotationSnap(snapped ? Math.PI / 12 : null);
    transform.setScaleSnap(snapped ? 0.1 : null);
    if (Object.keys(options).length) refresh();
    return { tool, grid: grid.visible, snap: snapped, target: controls.target.toArray() };
  });
  const ctx = (el('axes') as HTMLCanvasElement).getContext('2d')!;
  function drawAxes() {
    const q = camera.quaternion.clone().invert();
    ctx.clearRect(0, 0, 156, 156);
    ctx.lineWidth = 4;
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px system-ui';
    ['#ff8385', '#83e9a2', '#84b9ff'].map((color, i) => ({
      color, label: 'XYZ'[i], v: new Vector3().setComponent(i, 1).applyQuaternion(q)
    })).sort((a, b) => a.v.z - b.v.z).forEach(({ color, label, v }) => {
      const x = 78 + 57 * v.x, y = 78 - 57 * v.y;
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(78, 78);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a2025';
      ctx.fillText(label, x, y + 7);
    });
  }
  controls.addEventListener('change', drawAxes);
  const observer = new ResizeObserver(() => home());
  observer.observe(canvas);
  view.own({ dispose: () => { observer.disconnect(); disconnect(); } });
  refresh();
  drawAxes();
  return { controls, refresh };
}
