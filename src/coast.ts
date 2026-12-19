import {
  Boxes, ChevronDown, createElement, createIcons, Layers, Maximize, Minimize, Orbit,
  Palette, RotateCcw, Scaling, SlidersHorizontal, Sunset, Triangle, ZoomIn, ZoomOut
} from 'lucide';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GameObject } from './engine/core/GameObject';
import { Script } from './engine/components/Script';
import { createGame3D, type Backend, Quality, Shading } from './engine/3d';
import { createCoast } from './example/coastScene';

createIcons({ nameAttr: 'data-icon', icons: {
  Boxes, ChevronDown, Layers, Maximize, Orbit, Palette, RotateCcw,
  Scaling, SlidersHorizontal, Sunset, Triangle, ZoomIn, ZoomOut
} });
const el = (id: string) => document.getElementById(id)!;
const canvas = el('coast') as HTMLCanvasElement;
const quality = el('quality') as HTMLSelectElement;
const queryBackend = new URLSearchParams(location.search).get('backend');
const requestedBackend: Backend = queryBackend === 'webgpu' || queryBackend === 'webgl2' ? queryBackend : 'auto';

function showError(error: Error) {
  console.error(error);
  el('message').textContent = '无法渲染 3D 场景，请检查浏览器的图形加速设置。';
  el('retry').hidden = requestedBackend === 'webgl2';
  el('notice').hidden = el('back').hidden = false;
}

async function start() {
  const { engine, view } = await createGame3D({
    canvas, backend: requestedBackend,
    antialias: !matchMedia('(pointer: coarse)').matches,
    onError(error) {
      engine.stop();
      showError(error);
    }
  });
  const { camera } = view;
  const setStyle = createCoast(view);
  function style(mode: Shading) {
    setStyle(mode);
    for (const id of ['npr', 'pbr']) el(id).setAttribute('aria-pressed', String(id === mode));
  }
  style('npr');
  el('npr').onclick = () => style('npr');
  el('pbr').onclick = () => style('pbr');
  quality.onchange = () => {
    view.setQuality(quality.value as Quality);
    engine.setTargetFPS(quality.value === 'eco' ? 30 : 60);
  };
  engine.setTargetFPS(60);
  el('backend').textContent = view.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2';

  const controls = view.own(new OrbitControls(camera, canvas));
  controls.enablePan = false;
  controls.minPolarAngle = 0.3;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.autoRotateSpeed = 0.7;
  controls.addEventListener('change', view.invalidate);
  class OrbitScript extends Script {
    getTypeName() { return 'OrbitScript'; }
    start() {}
    update(seconds: number) { controls.update(seconds); }
  }
  const script = new GameObject('Camera orbit').addComponent(OrbitScript);
  function rotate(active: boolean) {
    controls.autoRotate = script.enabled = active;
    el('orbit').setAttribute('aria-pressed', String(active));
    el('fps').textContent = active ? '运行中' : '静止';
  }
  let framing = 1;
  function fit() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const factor = Math.max(1, 0.92 / aspect);
    controls.minDistance = 10;
    controls.maxDistance = 42 * factor;
    camera.position.sub(controls.target).multiplyScalar(factor / framing).add(controls.target);
    framing = factor;
    camera.fov = canvas.clientHeight < 440 ? 40 : 35;
    camera.updateProjectionMatrix();
    controls.update(0);
    view.invalidate();
  }
  function reset() {
    rotate(false);
    controls.target.set(0, 3.6, 0);
    camera.position.set(12.8, 9.6, 24.6);
    framing = 1;
    fit();
  }
  function zoom(factor: number) {
    camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
    controls.update();
  }
  reset();
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);
  engine.eventSystem.on('engine:clear', () => observer.disconnect());
  engine.eventSystem.on('engine:restart', reset);
  controls.addEventListener('start', () => rotate(false));
  el('orbit').onclick = () => rotate(!script.enabled);
  el('reset').onclick = reset;
  el('near').onclick = () => zoom(0.82);
  el('far').onclick = () => zoom(1 / 0.82);
  el('expand').hidden = !document.fullscreenEnabled;
  el('expand').onclick = () => document.fullscreenElement ? document.exitFullscreen() : el('app').requestFullscreen();
  document.addEventListener('fullscreenchange', () => {
    const button = el('expand');
    button.title = document.fullscreenElement ? '退出全屏' : '全屏';
    button.setAttribute('aria-label', button.title);
    button.replaceChildren(createElement(document.fullscreenElement ? Minimize : Maximize));
  });

  let startTime = 0, count = 0;
  engine.eventSystem.on('engine:afterFrame', () => {
    const now = performance.now();
    if (script.enabled) {
      if (!count++) startTime = now;
      if (now - startTime < 400) return;
      el('fps').textContent = `${Math.round((count - 1) * 1000 / (now - startTime))} FPS`;
    }
    count = 0;
    const stats = view.getRenderStats();
    el('calls').textContent = String(stats.drawCalls);
    el('tris').textContent = stats.triangles.toLocaleString('en-US');
    el('resolution').textContent = `${canvas.width} \u00d7 ${canvas.height}`;
  });
  Object.assign(window, { GameEngine: { instance: engine, view, controls } });
  el('notice').hidden = true;
  engine.start();
}

start().catch(showError);
