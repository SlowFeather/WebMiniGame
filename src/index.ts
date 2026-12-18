import {
  Activity, BoxDashed, Boxes, Cpu, createElement, createIcons, Frame, Layers, Maximize,
  Minimize, Orbit, Pause, Play, RotateCcw, Scaling, Scan, StepForward
} from 'lucide';
import { Engine, GameObject, RenderSystem, ScriptSystem } from './engine';
import { OrbitScene } from './example/orbitScene';

createIcons({
  nameAttr: 'data-icon',
  icons: { Activity, BoxDashed, Boxes, Cpu, Frame, Layers, Maximize, Orbit, Pause, RotateCcw, Scaling, Scan, StepForward }
});

const element = (id: string) => document.getElementById(id)!;
const canvas = element('gameCanvas') as HTMLCanvasElement;
const outline = element('outline') as HTMLInputElement;
const overlay = element('regions');
const engine = Engine.instance;
const renderer = new RenderSystem(canvas);
engine.registerSystem('Script', new ScriptSystem());
engine.registerSystem('Render', renderer);
const scene = new GameObject('Orbit').addComponent(OrbitScene);
let sized = false;

function resize() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height || (sized && width === canvas.width && height === canvas.height)) return;
  sized = true;
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.imageSmoothingEnabled = false;
  scene.resize(width, height);
  element('resolution').textContent = `${width} \u00d7 ${height}`;
  renderer.invalidate();
}

const boxes: HTMLElement[] = [];
function updateOverlay() {
  const regions = renderer.getDirtyRegions();
  if (!outline.checked) return;
  while (boxes.length < regions.length) boxes.push(overlay.appendChild(document.createElement('i')));
  boxes.forEach((box, index) => {
    const r = regions[index];
    box.hidden = !r;
    if (!r) return;
    box.style.transform = `translate(${r.x}px,${r.y}px)`;
    box.style.width = `${r.width}px`;
    box.style.height = `${r.height}px`;
  });
}

let sampleStart = performance.now();
let frames = 0;
let cost = 0;
function updateStats() {
  updateOverlay();
  const now = performance.now();
  frames++;
  cost += renderer.getPerformanceStats().lastUpdateTime;
  if (scene.enabled && frames > 1 && now - sampleStart < 300) return;
  const stats = renderer.getRenderStats();
  const percent = 100 * stats.redrawnPixels / (canvas.width * canvas.height);
  const elapsed = now - sampleStart;
  if (!scene.enabled || elapsed >= 300) {
    element('fps').textContent = scene.enabled ? String(Math.round(1000 * frames / elapsed)) : '0';
  }
  element('area').textContent = percent ? percent.toFixed(2) : '0';
  element('count').textContent = String(stats.dirtyRegions);
  element('drawn').textContent = String(stats.drawnRenderers);
  element('total').textContent = `/ ${engine.getActiveComponentCount('Renderer')}`;
  element('cost').textContent = (cost / frames).toFixed(2);
  if (elapsed >= 300 || !scene.enabled) {
    frames = cost = 0;
    sampleStart = now;
  }
}

function iconButton(id: string, label: string, icon: Parameters<typeof createElement>[0]) {
  const button = element(id);
  button.setAttribute('aria-label', label);
  button.title = label;
  button.replaceChildren(createElement(icon));
}

function play(enabled: boolean) {
  scene.enabled = enabled;
  frames = cost = 0;
  sampleStart = performance.now();
  iconButton('play', enabled ? '暂停' : '播放', enabled ? Pause : Play);
  element('status').textContent = enabled ? '运行中' : '已暂停';
  element('status').classList.toggle('paused', !enabled);
}

element('play').onclick = () => play(!scene.enabled);
element('step').onclick = () => {
  if (scene.enabled) play(false);
  scene.update(1 / 60);
};
element('reset').onclick = () => scene.reset();
outline.onchange = () => {
  overlay.hidden = !outline.checked;
  updateOverlay();
};
for (const mode of ['dirty', 'full'] as const) {
  element(mode).onclick = () => {
    renderer.setRenderMode(mode);
    element('dirty').setAttribute('aria-pressed', String(mode === 'dirty'));
    element('full').setAttribute('aria-pressed', String(mode === 'full'));
    frames = cost = 0;
    sampleStart = performance.now();
  };
}
element('expand').hidden = !document.fullscreenEnabled;
element('expand').onclick = () => document.fullscreenElement
  ? document.exitFullscreen() : element('app').requestFullscreen();
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) iconButton('expand', '退出全屏', Minimize);
  else iconButton('expand', '全屏', Maximize);
});

const observer = new ResizeObserver(resize);
observer.observe(canvas);
engine.eventSystem.on('engine:restart', () => scene.reset());
engine.eventSystem.on('engine:clear', () => observer.disconnect());
engine.eventSystem.on('engine:afterFrame', updateStats);
Object.assign((window as any).GameEngine, { instance: engine, renderer, scene });
resize();
engine.start();
