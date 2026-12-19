import {
  AudioLines, ChevronLeft, ChevronRight, ChevronUp, CircleDot, createElement, createIcons, Download, Droplet, GitFork,
  FolderOpen, Orbit, RotateCcw, Settings, Sparkle, Undo2, Waves, X, CloudRain, Sun, Magnet, ArrowLeftRight
} from 'lucide';
import { Engine } from './engine/core/Engine';
import type { Backend } from './engine/3d';
import { ComponentSystem } from './engine/core/ComponentSystem';
import { Journey, storageKey, transitionTicks } from './life/journey';
import { chapters, pages, dimension, storyDimension } from './life/story';
import { Ocean } from './life/ocean';
import { controls } from './life/controls';
import { Sound } from './life/sound';
import { clamp } from './life/levels';
import { bridgeOpen } from './life/rooms';
import { unbound } from './life/tidewheel';
import { drawDimensionTransition } from './life/dimension';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const set = (id: string, text: string) => {
  const target = el(id);
  if (target.textContent !== text) target.textContent = text;
};
createIcons({ nameAttr: 'data-icon', icons: { ChevronLeft, ChevronRight, ChevronUp, Download, Droplet, FolderOpen, GitFork, Settings, Sparkle, RotateCcw, X } });
el('texture').style.backgroundImage = `url(${require('./life/paper-grain.webp')})`;
const params = new URLSearchParams(location.search);
const requestedBackend: Backend = params.get('backend') === 'webgpu' || params.get('backend') === 'webgl2'
  ? params.get('backend') as Backend : 'auto';
const engine = Engine.instance;
const driver = params.get('driver') === '1';
const game = new Journey(driver);
const store = storageKey + (driver ? ':test' : '');
const flat = el<HTMLCanvasElement>('ocean'), volume = el<HTMLCanvasElement>('volume');
const veil = el<HTMLCanvasElement>('veil'), veilContext = veil.getContext('2d')!;
const ocean = new Ocean(flat);
const sound = new Sound();
const menu = el<HTMLDialogElement>('menu'), decision = el<HTMLDialogElement>('decision');
const file = el<HTMLInputElement>('file');
const flags = ['sound', 'reduceMotion', 'assist', 'leftHanded', 'flatRooms'] as const;
let world: Awaited<ReturnType<typeof import('./life/world').makeWorld>> | undefined;
let loading: Promise<void> | undefined;
let now = 0, debt = 0, dirty = true, frames = 0;
let settle = 0;
const spatial3d = () => !game.flatRoom && dimension(game.page.mode) >= 3;
const three = () => game.canOrbit;
const wake = () => { dirty = true; engine.requestFrame(); };
const reset = controls(game, (x, y) => world?.pick(x, y), wake);
const controlsText = {
  calendar: '排满三项日程，每天不超时，红线两端相依',
  street: '点亮街上的每扇窗',
  score: '点亮数字，让每行每列的和对上边缘的雨量',
  mirror: '让两粒光同时抵达各自的金环',
  album: '按记忆册中的顺序和晴雨复原旅程',
  loom: '转动线轴，让红线接通每一处',
  crossing: '晴时过金桥，雨时过青桥',
  carry: '把物件推上每一道金环', ledger: '把月光分进信封，恰好填满',
  current: '穿过潮门，避开荆棘', undertow: '切换相位，穿过下一道潮门',
  ribbon: '沿金线滑行，让光环蓄满', duet: '交换步幅，让两粒光各自入环',
  shoal: '吸收微光，靠近月心', maze: '点亮星芒，找到出口',
  unwind: '转动潮盘，借桥换轨，解开星结',
  knot: '让金线的缺口对准上方', breath: '听见雨钟，在回声将落未落时轻点', weave: '熄灭彼此相连的灯',
  table: '接住与上方同形的星屑', island: '踏遍每块石板，走进光门', prism: '沿着棱，寻找红色的回声'
};
function fail(error: unknown) {
  console.error(error);
  el('error').hidden = false;
  el('error').replaceChildren('立体场景未能打开。');
  const retry = document.createElement('a');
  retry.textContent = '使用 WebGL 2 继续';
  const url = new URL(location.href);
  url.searchParams.set('backend', 'webgl2');
  retry.href = url.href;
  el('error').append(retry);
}
async function ensureWorld() {
  if (!three() || world) return;
  loading ??= import(/* webpackChunkName: "life-world" */ './life/world').then(async module => {
    world = await module.makeWorld(volume, requestedBackend, fail, wake);
    wake();
  });
  return loading;
}
function storageProblem(message: string) {
  game.storageError = message;
  set('status', message);
  set('warning', message);
}
let storageAvailable = true;
try {
  const initial = localStorage.getItem(store);
  if (initial) game.import(JSON.parse(initial));
} catch {
  storageAvailable = false;
  storageProblem('未能读取存档，原记录已保留。');
}
game.onSave = data => {
  if (!storageAvailable) return;
  try { localStorage.setItem(store, JSON.stringify(data)); }
  catch { storageProblem('自动存储不可用，请在设置中导出。'); }
};
game.onCue = sound.cue;
game.onStats = () => ({ frames, backend: three() ? world?.view.backend : 'canvas2d',
  render: three() && world ? { ...world.view.getRenderStats(), capabilities: world.view.capabilities(),
    camera: { yaw: game.cameraYaw }, projection: spatial3d() ? world.projection() : undefined } : null,
  sleeping: engine.getDebugInfo().sleeping });
type SlotView = 'checkpoints' | 'levels' | 'memories';
const chapterList = el<HTMLSelectElement>('chapterList');
const branches = el<HTMLButtonElement>('branches');
const prevChapter = el<HTMLButtonElement>('prevChapter'), nextChapter = el<HTMLButtonElement>('nextChapter');
chapterList.add(new Option(`全部章节 · ${pages.length} 关`, ''));
chapters.forEach((chapter, i) => {
  chapterList.add(new Option(`${String(i + 1).padStart(2, '0')}  ${chapter.title}`, chapter.id));
});
let routeDraft = game.decisions;
function drawCatalog(slots: HTMLElement) {
  slots.replaceChildren();
  slots.scrollTop = 0;
  const chapterIndex = chapterList.selectedIndex - 1;
  const scope = chapterIndex < 0 ? chapters : chapters.slice(0, chapterIndex);
  const prior = scope.filter(c => c.choice);
  branches.disabled = !prior.length;
  prevChapter.disabled = chapterIndex <= 0;
  nextChapter.disabled = chapterIndex >= chapters.length - 1;
  if (branches.disabled) branches.setAttribute('aria-expanded', 'false');
  const picker = document.createElement('div'), list = document.createElement('div');
  picker.id = 'branchChoices';
  picker.hidden = branches.getAttribute('aria-expanded') !== 'true';
  if (game.preview) {
    const back = document.createElement('button');
    back.className = 'row spread';
    back.append('退出验收预览', createElement(Undo2));
    back.onclick = () => { reset(); game.endPreview(); };
    slots.append(back);
  }
  slots.append(picker, list);
  for (const c of prior) {
    const label = document.createElement('label'), select = document.createElement('select');
    label.textContent = c.title;
    select.add(new Option(c.choice![1], '0'));
    select.add(new Option(c.choice![2], '1'));
    select.value = String(routeDraft[c.id] ?? 0);
    select.onchange = () => {
      routeDraft[c.id] = select.value === '1' ? 1 : 0;
      drawEntries();
    };
    label.append(select);
    picker.append(label);
  }
  function drawEntries() {
    const decisions = Object.fromEntries(prior.map(c => [c.id, routeDraft[c.id] ?? 0]));
    const entries = game.levels(chapterList.value || undefined, decisions);
    list.replaceChildren();
    let chapter = '';
    for (const entry of entries) {
      if (entry.chapter !== chapter) {
        chapter = entry.chapter;
        const h = document.createElement('h3');
        h.textContent = `${String(entry.chapterIndex + 1).padStart(2, '0')}  ${entry.chapterTitle} · ${entry.age}`;
        list.append(h);
      }
      const b = document.createElement('button');
      b.className = `level${entry.current ? ' current' : ''}${entry.preview ? ' preview' : ''}`;
      const title = document.createElement('span');
      title.className = 'level-title';
      const name = document.createElement('span');
      name.textContent = `${entry.part + 1}. ${entry.title}`;
      if (entry.variant) {
        const choice = chapters.find(c => c.id === entry.variant!.chapter)!.choice!;
        name.append(createElement(GitFork));
        name.title = `分支：${choice[entry.variant.option + 1]}`;
      }
      const mark = document.createElement('span');
      mark.textContent = entry.preview ? '预览中' : entry.current ? '当前' : entry.unlocked ? '已到达' : '验收';
      title.append(name, mark);
      const meta = document.createElement('span');
      meta.className = 'level-meta';
      meta.textContent = `${entry.progression.label} · 难度 ${entry.challenge}`;
      const added = document.createElement('span');
      added.className = 'level-add';
      added.textContent = entry.progression.additions.join('；');
      b.append(title, meta, added);
      b.onclick = () => {
        reset();
        const path = Object.fromEntries(chapters.slice(0, entry.chapterIndex).filter(c => c.choice)
          .map(c => [c.id, decisions[c.id]]));
        const selected = game.execute({ op: 'game.level.select', id: entry.id, decisions: path });
        if (!selected.ok) set('warning', selected.error?.message ?? '无法进入该关卡。');
      };
      list.append(b);
    }
    set('duration', `${entries.length} 关 · 验收预览`);
  }
  drawEntries();
}
chapterList.onchange = () => drawCatalog(el('slots'));
prevChapter.onclick = () => { chapterList.selectedIndex--; drawCatalog(el('slots')); };
nextChapter.onclick = () => { chapterList.selectedIndex++; drawCatalog(el('slots')); };
branches.onclick = () => {
  const open = branches.getAttribute('aria-expanded') !== 'true';
  branches.setAttribute('aria-expanded', String(open));
  el('branchChoices').hidden = !open;
  el('slots').scrollTop = 0;
};
function drawSlots(view: SlotView = 'checkpoints') {
  const slots = el('slots');
  slots.replaceChildren();
  slots.scrollTop = 0;
  el('checkpoints').setAttribute('aria-pressed', String(view === 'checkpoints'));
  el('levels').setAttribute('aria-pressed', String(view === 'levels'));
  el('memories').setAttribute('aria-pressed', String(view === 'memories'));
  menu.classList.toggle('browsing', view === 'levels');
  el('levelTools').hidden = view !== 'levels';
  el('save').hidden = game.preview;
  el<HTMLButtonElement>('skip').disabled = game.phase === 'ending' || game.travelling;
  if (view === 'memories') {
    set('duration', '');
    const entries = game.memories();
    const letters = game.letters;
    if (!entries.length && !letters.length) slots.textContent = '还没有收进来的记忆。';
    for (const letter of letters.reverse()) {
      const h = document.createElement('h3'), item = document.createElement('article');
      h.textContent = `${letter.street} · ${letter.name}`;
      item.textContent = letter.text;
      slots.append(h, item);
    }
    for (const entry of entries.reverse()) {
      const h = document.createElement('h3');
      h.textContent = `${entry.chapter} · ${entry.title}`;
      slots.append(h);
      entry.items.forEach(({ name, weather, text }, i) => {
        const item = document.createElement('article'), heading = document.createElement('div'), p = document.createElement('p');
        heading.className = 'row';
        heading.append(createElement(weather ? CloudRain : Sun), `${i + 1} · ${name} · ${weather ? '雨' : '晴'}`);
        p.textContent = text;
        item.append(heading, p); slots.append(item);
      });
    }
    return;
  }
  if (view === 'levels') {
    routeDraft = game.decisions;
    chapterList.value = game.chapter.id;
    branches.setAttribute('aria-expanded', 'false');
    drawCatalog(slots);
    slots.querySelector('.current, .preview')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (!game.preview && game.bookmark) {
    const back = document.createElement('button');
    back.className = 'row spread';
    back.append(`回到原进度 · ${pages.find(p => p.id === game.bookmark)!.title}`, createElement(Undo2));
    back.onclick = () => { reset(); game.returnToBookmark(); };
    slots.append(back);
  }
  if (game.preview) {
    const back = document.createElement('button');
    back.textContent = '退出预览';
    back.onclick = () => { reset(); game.endPreview(); };
    slots.append(back);
  }
  for (let i = 0; !game.preview && i <= game.unlocked; i++) {
    const page = game.pageAt(i), chapter = chapters[page.chapter];
    if (!game.available(page.id)) continue;
    if (page.part === 0) {
      const h = document.createElement('h3');
      h.textContent = `${String(page.chapter + 1).padStart(2, '0')}  ${chapter.title} · ${chapter.age}`;
      slots.append(h);
    }
    const b = document.createElement('button');
    b.className = `row spread${i === game.current ? ' current' : ''}`;
    if (page.quest?.step === 1) {
      const header = document.createElement('h3');
      header.textContent = page.quest.title;
      slots.append(header);
    }
    b.append(page.quest ? `${page.quest.step}/${page.quest.count} · ${page.title}` : page.title, createElement(ChevronRight));
    b.onclick = () => { game.restore(page.id); reset(); };
    slots.append(b);
  }
  const seconds = Math.floor(game.activeMs / 1000);
  set('duration', `${Math.floor(seconds / 3600)} 时 ${Math.floor(seconds / 60) % 60} 分`);
  for (const id of flags) el<HTMLInputElement>(id).checked = !!game.settings[id];
}
el('checkpoints').onclick = () => drawSlots();
el('levels').onclick = () => drawSlots('levels');
el('memories').onclick = () => drawSlots('memories');
function dialogs() {
  if (game.paused) {
    decision.close();
    if (!menu.open) { drawSlots(); menu.showModal(); el('slots').querySelector('.current')?.scrollIntoView({ block: 'center' }); }
    return;
  }
  menu.close();
  const end = game.phase === 'ending';
  if ((!end && game.phase !== 'choice') || game.travelling) { decision.close(); return; }
  const question = game.page.choice;
  set('before', end ? '洄声 · 终' : game.storyLine);
  set('question', end ? game.storyLine : question![0]);
  set('first', end ? '回看这一生' : question![1]);
  set('second', end ? '回到第一粒光' : question![2]);
  if (!decision.open) decision.showModal();
}
function change() {
  const page = game.page, mode = page.mode;
  const volumeStage = three();
  volume.hidden = !volumeStage;
  flat.hidden = spatial3d();
  if (volumeStage) void ensureWorld().catch(fail);
  sound.enable(game.settings.sound && !game.paused);
  el('app').classList.toggle('left', game.settings.leftHanded);
  set('chapter', game.chapter.title);
  set('age', `${String(page.chapter + 1).padStart(2, '0')}  /  ${game.chapter.age}`);
  set('page', page.quest ? `${page.quest.step}/${page.quest.count} · ${page.title}` : page.title); set('prose', game.storyLine);
  const route = el('route');
  route.replaceChildren(el('line'));
  const marks = Math.min(8, game.chapter.pages.length);
  const position = Math.floor(page.part * marks / game.chapter.pages.length);
  for (let i = 0; i < marks; i++) {
    const mark = document.createElement('i');
    mark.className = `${i <= position ? 'lit' : ''} ${i === position ? 'now' : ''}`;
    route.append(mark);
  }
  const action = el('action');
  action.classList.remove('linked');
  const [icon, label] = ({
    calendar: [CircleDot, '安排或取消'],
    street: [ChevronRight, '进入选中的门'],
    score: [CircleDot, '标记当前音符'], mirror: [Undo2, '两人退回上一步'],
    album: [CloudRain, '切换记忆中的晴雨'],
    loom: [RotateCcw, '转动线轴'],
    crossing: [CloudRain, '变换晴雨'],
    carry: [Undo2, '撤回一步'], ledger: [Undo2, '取回上一笔'],
    current: [Waves, '潮汐护盾'], undertow: [Sparkle, '换相'], shoal: [Waves, '冲刺'],
    ribbon: [Magnet, '吸附金线'], duet: [ArrowLeftRight, '交换步幅'],
    maze: [Undo2, '回退'], weave: [CircleDot, '拨动'],
    unwind: [Orbit, '沿小桥换轨'],
    knot: [Orbit, '解线'], breath: [AudioLines, '回应'], island: [Undo2, '回退'], prism: [Orbit, '跨越时间'],
    table: [Waves, '接取']
  } as const)[mode];
  action.replaceChildren(createElement(icon));
  action.hidden = mode === 'table';
  action.title = label; action.setAttribute('aria-label', label);
  el('joystick').style.visibility = mode === 'breath' || mode === 'undertow' ? 'hidden' : 'visible';
  el('petals').hidden = !['current', 'undertow', 'shoal', 'ribbon'].includes(mode);
  dialogs();
  wake();
}
function draw() {
  const r = game.round, s = r.stage, m = r.map;
  const t = game.settings.reduceMotion ? r.tick / 60 : now;
  if (three()) {
    world?.draw(game, t);
    if (!spatial3d()) ocean.draw(game, t, true);
  }
  else ocean.draw(game, t);
  const v = 1 - Math.abs(1 - 2 * game.transition / transitionTicks);
  const shift = game.dimensionShift;
  const width = veil.clientWidth, height = veil.clientHeight, ratio = Math.min(2, window.devicePixelRatio || 1);
  const pixelWidth = Math.max(1, Math.round(width * ratio)), pixelHeight = Math.max(1, Math.round(height * ratio));
  if (veil.width !== pixelWidth || veil.height !== pixelHeight) {
    veil.width = pixelWidth;
    veil.height = pixelHeight;
  }
  veilContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (shift) {
    drawDimensionTransition(veilContext, width, height, shift.from, shift.to, shift.progress, !game.settings.reduceMotion);
    veil.style.opacity = '1';
  } else {
    veilContext.clearRect(0, 0, width, height);
    if (three() && !world && spatial3d()) {
      veilContext.fillStyle = '#ffefd0';
      veilContext.fillRect(0, 0, width, height);
      veil.style.opacity = '1';
    } else if (game.travelling) {
      veilContext.fillStyle = `rgba(255,239,208,${v * v * (3 - 2 * v)})`;
      veilContext.fillRect(0, 0, width, height);
      veil.style.opacity = '1';
    } else veil.style.opacity = '0';
  }
  const since = r.tick - (s.mode === 'crossing' ? s.arrived : 0);
  el('narration').style.opacity = since < 275 ? '1' : '0';
  let goal = s.mode === 'shoal' && s.eaten === m.quota ? '靠近月心' : controlsText[s.mode];
  if (s.mode === 'street') {
    set('page', `${game.page.title} · ${m.houses![s.at].name}`);
    set('prose', game.storyLine);
    el('narration').style.opacity = '1';
    if (s.done.length === m.houses!.length) goal = '走出旧街';
  }
  if (s.mode === 'current' && game.page.chapter >= 6) goal = '避开来车，收集站台的星光';
  if (s.mode === 'ribbon') {
    const charged = s.caught >= m.ribbon!.required;
    if (r.shield) goal = '金线牵着我';
    else if (charged) goal = '这一段亮了';
    el('action').classList.toggle('linked', !!r.shield);
  }
  if (s.mode === 'duet') {
    const score = m.duet!;
    const mark = score.marks[s.beat];
    if (s.beat === score.marks.length - 1) goal = '合在同一点，让海展开';
    else if (mark && (s.beat || s.swapped))
      goal = `${mark[2] ? '反向' : '同向'} · ${s.swapped ? '金一步，青两步' : '金两步，青一步'}`;
    el('action').classList.toggle('linked', s.swapped);
  }
  if (s.mode === 'undertow') {
    const next = m.course!.rows[s.row];
    goal = next ? `${s.phase === next.phase ? '保持' : '切换到'}${next.phase ? '回声相位' : '潮汐相位'} · 穿过下一道门` : '穿过最后一道潮门';
  }
  if (s.mode === 'crossing' || s.mode === 'album') {
    const action = el('action'), label = s.weather ? '转晴' : '落雨';
    if (action.title !== label) {
      action.replaceChildren(createElement(s.weather ? Sun : CloudRain));
      action.title = label; action.setAttribute('aria-label', label);
    }
    if (s.mode === 'crossing') {
      set('page', s.found ? m.town!.stops[s.found - 1][0] : game.page.title);
      set('prose', game.storyLine);
      goal = `${m.town!.stops[s.found]?.[0] ?? '光门'} · ${goal}`;
    }
  }
  if (s.mode === 'mirror' && m.pair!.flip) goal = '左右相反 · ' + goal;
  if (s.mode === 'unwind') {
    const bridge = m.wheel!.across[s.cell] >= 0;
    if (unbound(m.wheel!, s)) goal = '潮水已退，穿过外圈的光门';
    else if (bridge) goal = '桥已接通 · 轻点换轨';
    el('action').classList.toggle('linked', bridge);
  }
  if (s.mode === 'carry' && m.room!.bridges.length)
    goal = bridgeOpen(m.room!, s.boxes) ? `桥已升起 · ${goal}` : '点亮一枚金环，让桥升起';
  const opening = game.phase === 'ready' || ['street', 'unwind', 'duet', 'ribbon', 'undertow'].includes(s.mode);
  set('goal', since >= 352 || opening ? goal : '');
  el('goal').classList.toggle('opening', opening);
  const progress = clamp(game.fraction, 0, 1);
  el('line').style.width = `${100 * (game.page.part + progress) / game.chapter.pages.length}%`;
  el('action').style.setProperty('--cool', `${(1 - r.cooldown / 235) * 360}deg`);
  for (const [i, petal] of Array.from(el('petals').children).entries()) petal.classList.toggle('spent', i >= r.health);
  const count = s.mode === 'calendar' ? `${s.shifts.length}/${m.week!.goal.reduce((a, b) => a + b, 0)}` :
    s.mode === 'street' ? `${s.done.length}/${m.houses!.length}` :
    s.mode === 'score' ? `${Math.round(progress * m.width * 2)}/${m.width * 2}` :
    s.mode === 'mirror' ? `${progress * 2}/2` :
    s.mode === 'album' ? `${s.chosen.length}/${m.memory!.stops.length}` :
    s.mode === 'loom' ? `${Math.min(s.spools.length, 1 + Math.round(progress * s.spools.length))}/${s.spools.length}` :
    s.mode === 'crossing' ? `${s.found}/${m.town!.stops.length}` :
    s.mode === 'carry' ? `${s.boxes.filter(i => m.board!.lights.includes(i)).length}/${s.boxes.length}` :
    s.mode === 'ledger' ? `${s.allocations.length}/${m.book!.slips.length}` :
    s.mode === 'current' || s.mode === 'undertow' ? String(s.stars).padStart(2, '0') :
    s.mode === 'ribbon' ? `${s.stars}/${m.ribbon!.pins.length - 1}` :
    s.mode === 'duet' ? `${s.beat}/${m.duet!.marks.length}` :
    s.mode === 'shoal' ? `${s.eaten}/${m.quota}` : s.mode === 'maze' ? `${m.board!.lights.length - s.lights.length}/${m.board!.lights.length}` :
    s.mode === 'table' ? `${s.meals}/${m.dishes.length}` : s.mode === 'knot' ? `${s.rings}/${m.turns.length}` :
    s.mode === 'unwind' ? `${m.wheel!.knots.filter((_, i) => s.lit & 1 << i).length}/${m.wheel!.knots.length}` :
    s.mode === 'breath' ? `${s.beats}/${m.rhythm.beats.length}` : s.mode === 'island' ? `${s.path.length}/${m.board!.walls.filter(v => !v).length}` :
    s.mode === 'prism' ? `${m.targets.length - s.lights.length}/${m.targets.length}` : `${s.bits.toString(2).split('1').length - 1}`;
  set('amount', s.mode === 'maze' && !m.board!.lights.length ? '1' : count);
  frames++;
}

class LifeSystem extends ComponentSystem {
  readonly updateWhenEmpty = true;
  getComponentTypes() { return []; }
  getPriority() { return 25; }
  needsNextFrame() {
    return dirty || (!driver && !game.paused && (!spatial3d() || !!world) && (game.continuous || settle > 0));
  }
  update(dt: number) {
    if (!this.needsNextFrame()) return;
    dirty = false;
    if (!driver && !game.paused && (!spatial3d() || world)) {
      now += dt;
      debt += dt * 60;
      while (debt >= 1) {
        const stage = game.round.stage;
        const old = 'at' in stage && three() ? stage.at : -1;
        game.step();
        if ('at' in stage && old >= 0 && old !== stage.at) settle = 15;
        else if (settle) settle--;
        debt--;
      }
      if (game.phase === 'play') sound.music(game.page.chapter);
    }
    draw();
  }
}
game.onChange = change;
el('settings').onclick = () => { reset(); game.pause(true); };
el('close').onclick = () => game.pause(false);
el('again').onclick = () => { reset(); game.restart(); };
el('skip').onclick = () => { reset(); game.skipCurrent(); };
menu.oncancel = decision.oncancel = e => { e.preventDefault(); game.pause(!game.paused); };
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !menu.open && !decision.open) { e.preventDefault(); reset(); game.pause(true); }
});
for (const id of flags) {
  const input = el<HTMLInputElement>(id);
  input.onchange = () => game.configure({ [id]: input.checked });
}
for (const [id, index] of [['first', 0], ['second', 1]] as const) {
  el(id).onclick = () => {
    reset();
    if (game.phase === 'ending') {
      if (index === 0) game.pause(true);
      else if (game.preview) game.endPreview();
      else game.restore(pages[0].id, true);
    } else game.choose(index);
  };
}
el('save').onclick = () => {
  const a = document.createElement('a');
  a.download = `aftertide-${game.page.id}.json`;
  a.href = URL.createObjectURL(new Blob([JSON.stringify(game.export())], { type: 'application/json' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
el('open').onclick = () => file.click();
file.onchange = async () => {
  const chosen = file.files?.[0];
  if (!chosen) return;
  try {
    if (chosen.size > 4000000) throw Error();
    game.import(JSON.parse(await chosen.text()));
    storageAvailable = true;
    game.persist();
    storageProblem('');
  } catch { set('warning', '存档无效，未替换已有进度。'); }
  finally { file.value = ''; }
};
document.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
document.addEventListener('keydown', () => sound.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    reset(); game.persist();
    if (!driver && game.phase !== 'ending' && !game.paused) game.pause(true);
  }
});
window.addEventListener('resize', wake);
engine.setTargetFPS(60);
engine.registerSystem('Life', new LifeSystem());
if (!driver) window.setInterval(() => {
  if (!document.hidden && !game.paused && game.phase !== 'ending') game.persist();
}, 30000);
window.addEventListener('pagehide', () => game.persist());
change();
game.persist();
if (!driver && !document.hidden) game.activity();
engine.start();
function samplePixels() {
  const layered = three() && !spatial3d();
  const canvas = three() ? volume : flat;
  if (three()) engine.forceRender();
  const sampler = document.createElement('canvas');
  sampler.width = 128; sampler.height = 128;
  const ctx = sampler.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0, 128, 128);
  if (layered) ctx.drawImage(flat, 0, 0, 128, 128);
  const pixels = ctx.getImageData(0, 0, 128, 128).data;
  const rgb = [];
  for (let i = 0; i < pixels.length; i += 4) rgb.push(pixels[i] << 16 | pixels[i + 1] << 8 | pixels[i + 2]);
  return { canvas: layered ? 'composite' : canvas.id, rgb };
}
Object.assign(window, {
  GameAI: Object.freeze({ version: 1, ...(driver ? { pixels: samplePixels } : {}), execute: async (cmd: unknown) => {
    const before = game.elapsed;
    const result = game.execute(cmd);
    if (!result.ok || typeof cmd !== 'object' || !cmd || !('op' in cmd) ||
        ['game.observe', 'game.state', 'capabilities', 'save.list', 'game.story', 'game.levels', 'game.pacing',
          'game.memories', 'game.letters', 'save.export'].includes(String(cmd.op))) return result;
    if (driver && cmd.op === 'game.step') now += Math.max(0, game.elapsed - before) / 60;
    if (three()) await ensureWorld();
    if (driver) { dirty = false; draw(); }
    else wake();
    return result;
  } })
});
