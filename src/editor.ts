import {
  Box, Boxes, ChevronDown, ChevronRight, Circle, Copy, createElement, createIcons, Cylinder,
  Download, Eye, EyeOff, FilePlus, Focus, FolderOpen, Grid3x3, House, Layers, Lightbulb, ListTree,
  Magnet, MousePointer2, Move, Orbit, Package, Pause, Play, Plus, Redo2, Rotate3d, Save, Scaling,
  Search, SlidersHorizontal, Square, SquareTerminal, StepForward, Trash2, Undo2, Upload, X, type IconNode
} from 'lucide';
import { createGame3D, type Backend } from './engine/3d';
import { Command, SceneChunk, SceneFile, SceneObject, SceneRuntime } from './engine/3d/scene';
import { gardenScene, prefabs } from './example/garden';
import { drawInspector } from './editor/inspector';
import { viewport } from './editor/viewport';

createIcons({ nameAttr: 'data-icon', icons: { Box, ChevronDown, Copy, Download, Focus, FolderOpen,
  Grid3x3, House, Layers, ListTree, Magnet, MousePointer2, Move, Orbit, Pause, Play, Plus, Redo2,
  Rotate3d, Save, Scaling, Search, SlidersHorizontal, Square, SquareTerminal, StepForward, Trash2, Undo2, X } });
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const disable = (id: string, value: boolean) => { el<HTMLButtonElement>(id).disabled = value; };
const text = (id: string, value: string) => { el(id).textContent = value; };
const canvas = el<HTMLCanvasElement>('world');
const dialog = el<HTMLDialogElement>('dialog');
const json = el<HTMLTextAreaElement>('json');
const examples = el<HTMLSelectElement>('examples');
const search = el<HTMLInputElement>('search');
const menu = el('menu');
const queryBackend = new URLSearchParams(location.search).get('backend');
const requestedBackend: Backend = queryBackend === 'webgpu' || queryBackend === 'webgl2' ? queryBackend : 'auto';
const key = 'WebMiniGame.scene.v1';
const stringify = (data: unknown) => JSON.stringify(data, null, 2);
const iconFor = (kind: SceneObject['kind']) => ({
  group: Boxes, light: Lightbulb, box: Box, prefab: Package, model: Package, cone: Box,
  cylinder: Cylinder, sphere: Circle, capsule: Cylinder
})[kind];

function button(icon: IconNode, title: string, click: () => void, label = '') {
  const result = document.createElement('button');
  result.title = title;
  result.setAttribute('aria-label', title);
  result.append(createElement(icon));
  if (label) {
    const span = document.createElement('span');
    span.className = 'cut';
    span.textContent = label;
    result.append(span);
  }
  result.onclick = click;
  return result;
}

function popup(anchor: HTMLElement, items: [IconNode, string, () => void][]) {
  menu.replaceChildren(...items.map(([icon, title, fn]) => button(icon, title, () => {
    menu.hidden = true;
    fn();
  }, title)));
  menu.hidden = false;
  const rect = anchor.getBoundingClientRect();
  menu.style.left = `${Math.min(rect.left, innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.min(rect.bottom + 5, innerHeight - menu.offsetHeight - 8)}px`;
}

function drawer(id?: string) {
  for (const panel of ['hierarchy', 'inspector']) el(panel).classList.toggle('open', id === panel);
  el('shade').hidden = !id;
}
el('treeButton').onclick = () => drawer('hierarchy');
el('propsButton').onclick = () => drawer('inspector');
el('shade').onclick = () => drawer();
el('close').onclick = () => dialog.close();
document.addEventListener('pointerdown', e => { if (!menu.contains(e.target as Node)) menu.hidden = true; });

function fail(error: unknown) {
  console.error(error);
  const retry = document.createElement('a');
  retry.href = '?backend=webgl2';
  retry.textContent = '使用 WebGL 2 重试';
  el('loading').replaceChildren(String(error), retry);
  el('loading').hidden = false;
}

async function start() {
  const { engine, view } = await createGame3D({
    canvas, backend: requestedBackend,
    antialias: !matchMedia('(pointer: coarse)').matches, onError: fail
  });
  const runtime = await SceneRuntime.create(view, gardenScene, prefabs);
  const collapsed = new Set<string>();
  let lastSelected: string | null = null;
  let lastChunks = '';
  let serial = 0;
  function nextId(kind: string) {
    let id: string;
    do { id = `${kind}-${++serial}`; } while (runtime.getNode(id) || runtime.export().chunks.some(c => c.id === id));
    return id;
  }
  async function run(cmd: Command) {
    const result = await runtime.execute(cmd);
    text('notice', result.ok ? '' : result.error.message);
    if (!result.ok) refresh();
    return result.ok;
  }
  const { controls, refresh: refreshView } = viewport(runtime, run);
  const select = (id: string | null) => run({ op: 'editor.select', id });
  const update = (id: string, active: boolean) => run({ op: 'object.update', id, patch: { active } });
  function drawTree(file = runtime.export()) {
    const tree = el('tree');
    const scroll = tree.scrollTop;
    tree.replaceChildren();
    const filter = search.value.toLowerCase().trim();
    const byParent = new Map<string, SceneObject[]>();
    for (const item of file.objects) {
      const parent = item.parent ?? '';
      if (!byParent.has(parent)) byParent.set(parent, []);
      byParent.get(parent)!.push(item);
    }
    function add(item: SceneObject, depth: number) {
      const { name, id, kind, active } = item;
      const row = document.createElement('div');
      row.className = `row tree-item${id === runtime.selected ? ' chosen' : ''}${active === false ? ' muted' : ''}`;
      row.dataset.kind = kind;
      row.style.paddingLeft = `${depth * 14}px`;
      const children = byParent.get(id);
      const expand = button(collapsed.has(id) ? ChevronRight : ChevronDown, '折叠或展开', () => {
        if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
        drawTree();
      });
      if (!children || filter) expand.style.visibility = 'hidden';
      const pick = button(iconFor(kind), name ?? id, () => {
        void select(id);
        drawer();
      }, name ?? id);
      pick.className = 'pick';
      pick.ondblclick = () => el('focus').click();
      const eye = button(active === false ? EyeOff : Eye, active === false ? '显示' : '隐藏', () => update(id, active === false));
      eye.disabled = runtime.state !== 'edit';
      eye.className = 'eye';
      row.append(expand, pick, eye);
      tree.append(row);
      if (!filter && !collapsed.has(id)) children?.forEach(c => add(c, depth + 1));
    }
    const items = filter ? file.objects.filter(o => `${o.name} ${o.id}`.toLowerCase().includes(filter)) : byParent.get('');
    items?.forEach(o => add(o, 0));
    tree.scrollTop = scroll;
    text('count', String(file.objects.length));
  }
  function drawChunks() {
    const status = runtime.chunks.status();
    const signature = JSON.stringify(status);
    if (lastChunks === signature) return;
    lastChunks = signature;
    text('chunkCount', `${status.filter(s => s.state === 'ready').length}/${status.length}`);
    el('chunks').replaceChildren(...status.map(({ id, state, error }) => {
      const row = button(Layers, error ?? id, () => {
        const chunk = runtime.export().chunks.find(c => c.id === id);
        if (chunk) editChunk(chunk);
      }, id);
      const badge = document.createElement('small');
      badge.dataset.state = state;
      badge.textContent = { ready: '已加载', loading: '加载中', failed: '失败', cold: '未加载' }[state];
      row.append(badge);
      return row;
    }));
  }
  function refresh() {
    const file = runtime.export();
    el('title').querySelector('span')!.textContent = file.name;
    const editing = runtime.state === 'edit';
    disable('undo', !editing || !runtime.canUndo);
    disable('redo', !editing || !runtime.canRedo);
    disable('delete', !editing || !runtime.selected);
    disable('duplicate', !editing || !runtime.selected);
    disable('add', !editing);
    disable('addChunk', !editing);
    disable('play', runtime.state === 'playing');
    disable('pause', runtime.state !== 'playing');
    disable('step', runtime.state === 'playing');
    text('status', { edit: '编辑模式', paused: '已暂停', playing: '运行中' }[runtime.state]);
    if (lastSelected !== runtime.selected) el('fields').scrollTop = 0;
    lastSelected = runtime.selected;
    drawTree(file);
    drawChunks();
    drawInspector(el('fields'), runtime, run);
    refreshView();
  }
  runtime.subscribe(refresh);
  search.oninput = () => drawTree();
  el('tree').onclick = event => { if (event.target === el('tree')) void select(null); };
  for (const [id, op] of Object.entries({
    play: 'simulation.play', pause: 'simulation.pause', step: 'simulation.step', stop: 'simulation.reset',
    undo: 'history.undo', redo: 'history.redo'
  } as const)) el(id).onclick = () => run({ op });
  el('delete').onclick = () => runtime.selected && run({ op: 'object.delete', id: runtime.selected });
  async function create(object: SceneObject) {
    if (await run({ op: 'object.create', object })) {
      search.value = '';
      await select(object.id);
      drawer();
    }
  }
  el('duplicate').onclick = () => {
    if (!runtime.selected) return;
    const src = runtime.inspect(runtime.selected).spec;
    const [x, y, z] = src.position ?? [0, 0, 0];
    void create({ ...src, id: nextId(src.kind), name: `${src.name ?? src.id} 副本`, position: [x + 1, y, z] });
  };
  el('add').onclick = () => {
    const types: [SceneObject['kind'], string][] = [
      ['box', '立方体'], ['sphere', '球体'], ['cylinder', '圆柱体'], ['cone', '圆锥体'], ['capsule', '胶囊体'],
      ['group', '空对象'], ['light', '点光源'], ['model', 'glTF 模型']
    ];
    popup(el('add'), types.map(([kind, name]) => [iconFor(kind), name, () => {
      const object: SceneObject = { kind, name, id: nextId(kind), position: [0, 1, 0] };
      if (kind === 'model') {
        const path = prompt('同源 glTF / GLB 路径', '/assets/model.glb');
        if (!path) return;
        object.source = path;
      }
      if (kind === 'light') object.light = { type: 'point', color: '#ffd67c', intensity: 10 };
      void create(object);
    }]));
  };
  const save = () => {
    try {
      localStorage.setItem(key, JSON.stringify(runtime.export()));
      text('notice', '已保存到此浏览器');
    } catch (error) { text('notice', String(error)); }
  };
  const download = () => {
    const a = document.createElement('a');
    const file = runtime.export();
    a.download = `${file.name}.json`;
    a.href = URL.createObjectURL(new Blob([stringify(file)], { type: 'application/json' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  async function load(content: string | null) {
    try {
      if (!content) throw new Error('没有本地存档');
      const scene: SceneFile = JSON.parse(content);
      if (await run({ op: 'scene.import', scene })) el('home').click();
    } catch (error) { text('notice', String(error)); }
  }
  const fileInput = el<HTMLInputElement>('import');
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (file) await load(await file.text());
    fileInput.value = '';
  };
  el('save').onclick = save;
  el('download').onclick = download;
  for (const id of ['title', 'files']) el(id).onclick = () => popup(el(id), [
    [FilePlus, '新建场景', () => load(stringify({ ...gardenScene, name: '新场景', chunks: [],
      objects: gardenScene.objects.filter(o => o.kind === 'light') }))],
    [SlidersHorizontal, '场景设置', () => { void select(null); drawer('inspector'); }],
    [Save, '本地保存', save], [FolderOpen, '打开本地存档', () => load(localStorage.getItem(key))],
    [Upload, '导入场景', () => fileInput.click()], [Download, '导出场景', download],
    [Package, '绯樱庭院', () => load(stringify(gardenScene))]
  ]);
  const samples: [string, Command][] = [
    ['查询对象', { op: 'object.inspect', id: 'orb' }], ['所有对象', { op: 'object.list' }],
    ['视口工具', { op: 'editor.viewport', options: { tool: 'translate', grid: true, snap: true } }],
    ['相机视角', { op: 'camera.inspect' }],
    ['引擎状态', { op: 'engine.stats' }], ['物理射线', { op: 'physics.raycast', origin: [0, 8, 1.82], direction: [0, -1, 0], distance: 20 }],
    ['骨骼动画', { op: 'animation.play', id: 'flag', clip: 'Gust', fade: 0.3 }],
    ['分块状态', { op: 'chunk.list' }], ['全部命令与参数', { op: 'capabilities' }]
  ];
  for (const [name, cmd] of samples) examples.add(new Option(name, stringify(cmd)));
  examples.onchange = () => { json.value = examples.value; };
  function openDialog(caption: string, data: unknown, chunkId?: string) {
    const ai = !chunkId;
    text('caption', caption);
    text('submit', ai ? '执行' : '保存');
    el('output').hidden = true;
    examples.hidden = !ai;
    examples.selectedIndex = 0;
    json.value = stringify(data);
    el('removeChunk').hidden = ai || !runtime.export().chunks.some(c => c.id === chunkId);
    el('removeChunk').onclick = async () => {
      if (chunkId && await run({ op: 'chunk.delete', id: chunkId })) dialog.close();
    };
    el('form').onsubmit = async event => {
      event.preventDefault();
      disable('submit', true);
      try {
        const input = JSON.parse(json.value);
        if (!ai && input.id !== chunkId) throw new Error('分块 ID 不可修改');
        const result = await runtime.execute(ai ? input : { op: 'chunk.set', chunk: input });
        text('output', stringify(result));
        if (result.ok && !ai) dialog.close();
      } catch (error) { text('output', String(error)); }
      el('output').hidden = false;
      disable('submit', false);
    };
    dialog.showModal();
  }
  function editChunk(chunk: SceneChunk) { openDialog(`场景分块 · ${chunk.id}`, chunk, chunk.id); }
  el('addChunk').onclick = () => editChunk({ id: nextId('chunk'), center: [0, 0, 0], radius: 25, objects: [] });
  el('console').onclick = () => openDialog('AI 命令台', samples[0][1]);
  document.addEventListener('keydown', e => {
    if (dialog.open || (e.target as HTMLElement).matches('input,select,textarea')) return;
    if (e.key === 'Escape') { drawer(); menu.hidden = true; void select(null); }
    if (e.key === 'Delete') el('delete').click();
    if (e.ctrlKey || e.metaKey) {
      const action = ({ s: 'save', z: e.shiftKey ? 'redo' : 'undo', y: 'redo', d: 'duplicate' } as Record<string, string>)[e.key.toLowerCase()];
      if (action) { e.preventDefault(); el(action).click(); }
    }
  });
  text('backend', view.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2');
  engine.eventSystem.on('engine:afterFrame', () => {
    const stats = view.getRenderStats();
    text('calls', `${stats.drawCalls} Draws`);
    text('tris', `${stats.triangles.toLocaleString()} Tris`);
    text('size', `${canvas.width} × ${canvas.height}`);
    drawChunks();
  });
  await select('orb');
  Object.assign(window, { GameEngine: { instance: engine, view, controls },
    GameAI: Object.freeze({ version: 1, execute: (input: unknown) => runtime.execute(input) }) });
  el('loading').hidden = true;
  engine.start();
}
start().catch(fail);
