import { z } from 'zod';
import { baseOrder, chapters, dimension, pages, pageSchema, resolvePage, storyDimension, type StoryPage } from './story';
import { expectedPacing } from './pacing';
import { progressionFor } from './progression';
import { angle, type Cue, type Input, level, neutral, progress, Round, stageSchema } from './levels';
import { balances, fitsRoom, parseRoom, roomAt } from './household';
import { arrows, bridgeOpen, floorNames } from './rooms';
import { fitsLoom } from './loom';
import { fitsMirror } from './recording';
import type { DimensionShift } from './dimension';
import { agenda } from './calendar';
import { fitsWheel } from './tidewheel';
import { fitsDuet, fitsRibbon } from './lightline';

const index = z.int().min(0).max(4095);
const ticks = z.int().min(0).max(1e8);
const options = z.strictObject({
  sound: z.boolean(), reduceMotion: z.boolean(), assist: z.boolean(), leftHanded: z.boolean(),
  flatRooms: z.boolean().optional()
});
const choices = z.record(z.string().max(40), z.union([z.literal(0), z.literal(1)]));
const checkpoint = z.strictObject({
  id: z.string(), tick: ticks, stage: stageSchema, health: z.int().min(1).max(3),
  shield: ticks, cooldown: ticks, hurt: ticks, glow: ticks, phase: z.enum(['ready', 'play', 'choice', 'ending']),
  repeat: ticks, lastDirection: z.int().min(-1).max(3), choices, unvisited: z.literal(true).optional()
});
const saveSchema = z.strictObject({
  version: z.literal(1), current: index, unlocked: index, settings: options, elapsed: ticks,
  slots: z.record(pageSchema.shape.id, checkpoint), failures: ticks,
  activeMs: z.number().nonnegative().max(1e12).optional(),
  pageMs: z.record(pageSchema.shape.id, z.number().nonnegative().max(1e12)).optional(),
  bookmark: checkpoint.optional(),
  memories: z.record(pageSchema.shape.id, z.strictObject({
    rain: z.int().min(0).max(511), found: z.int().min(0).max(9)
  })).optional(),
  order: z.array(pageSchema.shape.id).max(4096).optional(),
  revisions: z.record(pageSchema.shape.id, z.string().max(48)).optional()
});
type Save = z.infer<typeof saveSchema>;
type Slot = z.infer<typeof checkpoint>;
const move = z.strictObject({
  x: z.number().min(-1).max(1).optional(), y: z.number().min(-1).max(1).optional(),
  action: z.boolean().optional(), tap: z.int().min(0).max(2500).optional(),
  turn: z.number().min(-Math.PI).max(Math.PI).optional()
});
const api = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('capabilities') }),
  z.strictObject({ op: z.literal('game.state') }),
  z.strictObject({ op: z.literal('game.observe') }),
  z.strictObject({ op: z.literal('game.pacing'), decisions: choices.optional() }),
  z.strictObject({ op: z.literal('game.story'), decisions: choices.optional() }),
  z.strictObject({ op: z.literal('game.memories') }),
  z.strictObject({ op: z.literal('game.letters') }),
  z.strictObject({ op: z.literal('game.input'), input: move }),
  z.strictObject({ op: z.literal('game.step'), frames: z.int().min(1).max(36000), input: move.optional() }),
  z.strictObject({ op: z.literal('game.pause') }),
  z.strictObject({ op: z.literal('game.resume') }),
  z.strictObject({ op: z.literal('game.restart') }),
  z.strictObject({ op: z.literal('game.skip') }),
  z.strictObject({ op: z.literal('game.choose'), option: z.union([z.literal(0), z.literal(1)]) }),
  z.strictObject({ op: z.literal('game.levels'), chapter: pageSchema.shape.id.optional(), decisions: choices.optional() }),
  z.strictObject({ op: z.literal('game.level.select'), id: z.string(), decisions: choices.optional() }),
  z.strictObject({ op: z.literal('game.level.exit') }),
  z.strictObject({ op: z.literal('game.settings'), patch: options.partial() }),
  z.strictObject({ op: z.literal('game.camera'), yaw: z.number().min(-Math.PI).max(Math.PI) }),
  z.strictObject({ op: z.literal('save.list') }),
  z.strictObject({ op: z.literal('save.return') }),
  z.strictObject({ op: z.literal('save.load'), id: z.string(), restart: z.boolean().optional() }),
  z.strictObject({ op: z.literal('save.export') }),
  z.strictObject({ op: z.literal('save.import'), save: saveSchema }),
  z.strictObject({ op: z.literal('test.end') }),
  z.strictObject({ op: z.literal('test.start'), id: z.string(), decisions: choices.optional(),
    override: pageSchema.partial().omit({ id: true }).optional() })
]);
export const storageKey = 'aftertide:journey:1';
export const transitionTicks = 94;
function seedOf(id: string) {
  let seed = 5381;
  for (const c of id) seed = Math.imul(seed, 33) ^ c.charCodeAt(0);
  return seed >>> 0;
}
const makeLevel = (page: StoryPage, choices: Slot['choices'] = {}, stored?: Slot['stage']) => {
  const earlier = chapters.slice(0, page.chapter).filter(c => c.choice).map(c => choices[c.id] ?? 0);
  if (stored?.mode === 'carry' && stored.layout === roomAt(page.challenge).layout)
    page = { ...page, room: undefined };
  return level(page, seedOf(page.mode === 'crossing' ? page.id + ':' + earlier.join('') : page.id));
};
const order = pages.map(p => p.id);
const revisions = Object.fromEntries(pages.map(p => [p.id, `${p.mode}:${p.challenge}:${p.stops?.length ?? 0}` +
  (p.wheel ? `:${seedOf(JSON.stringify(p.wheel))}` : '') +
  (p.ribbon || p.duet ? `:${seedOf(JSON.stringify(p.ribbon ?? p.duet))}` : '') +
  (p.houses ? `:${seedOf(p.houses.map(h => h.id).join(':'))}` : '') +
  (p.alternate ? `:${seedOf(JSON.stringify([p.alternate.chapter, p.alternate.mode, p.alternate.challenge]))}` : '')]));
const positions = new Map(order.map((id, i) => [id, i]));
function validDecisions(page: StoryPage, decisions: Slot['choices']) {
  return Object.keys(decisions).every(key =>
    chapters.slice(0, page.chapter).some(c => c.id === key && c.choice));
}
function blank(page: StoryPage, branch: Slot['choices']): Slot {
  const { id } = page;
  const { stage } = new Round(makeLevel(page, branch));
  return { id, stage, tick: 0, phase: 'ready', health: 3, shield: 0, cooldown: 0,
    hurt: 0, glow: 0, repeat: 0, lastDirection: -1, choices: { ...branch } };
}
function alignRoom(page: StoryPage, slot: Slot) {
  if (page.mode !== 'carry' || slot.stage.mode !== 'carry') return slot;
  const current = roomAt(page.challenge, page.room).layout;
  const classic = roomAt(page.challenge).layout;
  // In-progress pre-layout saves finish on their original floor, including the undo stack.
  if (slot.tick && (!slot.stage.layout || slot.stage.layout === classic)) slot.stage.layout = classic;
  else if (slot.stage.layout !== current) {
    const replacement = blank(page, slot.choices);
    if (slot.unvisited) replacement.unvisited = true;
    return replacement;
  }
  return slot;
}
function alignPages(save: Save) {
  const old = save.order ?? baseOrder;
  if (save.unlocked >= old.length || save.current > save.unlocked || new Set(old).size !== old.length ||
      old.slice(0, save.unlocked + 1).some(id => !save.slots[id] || save.slots[id].id !== id) ||
      Object.keys(save.slots).length !== save.unlocked + 1)
    throw Error('Missing unlocked checkpoint');
  const current = order.indexOf(old[save.current]);
  if (current < 0) throw Error('Current page no longer exists');
  const unlocked = Math.max(...old.slice(0, save.unlocked + 1).map(id => positions.get(id) ?? -1));
  const slots: Save['slots'] = {};
  let branch: Slot['choices'] = {};
  for (const base of pages.slice(0, unlocked + 1)) {
    const { id } = base;
    const slot = save.slots[id];
    if (slot) branch = slot.choices;
    const page = resolvePage(base, branch);
    const changed = save.revisions ? save.revisions[id] !== revisions[id] : slot?.stage.mode !== page.mode;
    if (!slot || changed) {
      slots[id] = blank(page, branch);
      if (page.address && (!slot || slot.unvisited)) slots[id].unvisited = true;
    } else slots[id] = alignRoom(page, slot);
  }
  let bookmark = save.bookmark;
  if (bookmark && save.revisions && save.revisions[bookmark.id] !== revisions[bookmark.id]) {
    const i = positions.get(bookmark.id);
    if (i === undefined || i > unlocked) bookmark = undefined;
    else {
      const page = resolvePage(pages[i], bookmark.choices);
      bookmark = blank(page, bookmark.choices);
    }
  }
  if (bookmark && positions.has(bookmark.id))
    bookmark = alignRoom(resolvePage(pages[positions.get(bookmark.id)!], bookmark.choices), bookmark);
  const memories: Save['memories'] = {};
  for (const [id, m] of Object.entries(save.memories ?? {})) {
    if (save.revisions && save.revisions[id] !== revisions[id]) continue;
    const page = pages[positions.get(id) ?? -1];
    if (!page || !slots[id] || page.mode !== 'crossing' || m.rain >= 2 ** m.found ||
        m.found > (page.stops?.length ?? 2)) throw Error('Invalid memory');
    memories[id] = m;
  }
  if (save.memories) save.memories = memories;
  const pageMs: NonNullable<Save['pageMs']> = {};
  for (const [id, milliseconds] of Object.entries(save.pageMs ?? {})) {
    const i = positions.get(id);
    if (i === undefined || i > unlocked) throw Error('Invalid page time');
    if (!save.revisions || save.revisions[id] === revisions[id]) pageMs[id] = milliseconds;
  }
  save.pageMs = pageMs;
  if (bookmark) save.bookmark = bookmark;
  else delete save.bookmark;
  return { ...save, order, current, unlocked, slots, revisions };
}
function checkedSave(input: unknown) {
  const parsed = alignPages(saveSchema.parse(input));
  const entries = Object.entries(parsed.slots);
  if (parsed.bookmark) entries.push([parsed.bookmark.id, parsed.bookmark]);
  for (const [id, slot] of entries) {
    const i = positions.get(id);
    if (i === undefined || i > parsed.unlocked || id !== slot.id) throw Error('Invalid node');
    const page = resolvePage(pages[i], slot.choices);
    if (slot.unvisited && (!page.address || i === parsed.current || slot.phase !== 'ready') ||
        slot.stage.mode !== page.mode || !validDecisions(page, slot.choices) ||
        (slot.phase === 'choice' && !page.choice) || (slot.phase === 'ending' && i !== pages.length - 1)) throw Error('Invalid node');
    const l = makeLevel(page, slot.choices, slot.stage), s = slot.stage;
    const done = slot.phase === 'choice' || slot.phase === 'ending';
    if ('at' in s) {
      const max = s.mode === 'prism' ? 16 : l.width ** 2;
      if (s.at >= max || ('path' in s && (!s.path.length || s.path[s.path.length - 1] !== s.at ||
          s.path.some(v => v >= max || l.board?.walls[v])))) throw Error('Invalid path');
      if ((s.mode === 'island' || s.mode === 'maze') && (s.path[0] !== l.board!.root ||
          new Set(s.path).size !== s.path.length || s.path.some((v, j) => j > 0 &&
            Math.abs(v % l.width - s.path[j - 1] % l.width) +
            Math.abs(Math.floor(v / l.width) - Math.floor(s.path[j - 1] / l.width)) !== 1))) throw Error('Broken path');
    }
    // Skipping the last page opens the ending without solving or even starting its puzzle.
    if ((slot.phase !== 'ending' && (slot.phase === 'ready') !== (slot.tick === 0)) || slot.shield > 44 || slot.cooldown > 235 ||
        slot.glow > 26 || slot.hurt > 80 || slot.repeat > 15) throw Error('Invalid timing');
    if (s.mode === 'calendar' && (s.at >= l.width * 3 || agenda(l.week!, s.shifts).invalid) ||
        s.mode === 'street' && (s.at >= page.houses!.length || new Set(s.done).size !== s.done.length ||
          s.done.some(k => k >= page.houses!.length)) ||
        s.mode === 'score' && (s.panes.length !== l.sheet!.notes.length || s.panes.some((v, j) =>
          l.sheet!.fixed[j] !== 0 && l.sheet!.fixed[j] !== v)) ||
        s.mode === 'mirror' && !fitsMirror(l.pair!, s) ||
        s.mode === 'album' && (s.focus >= l.memory!.stops.length || s.rain >= 2 ** l.memory!.stops.length ||
          s.chosen.some((v, j) => l.memory!.sequence[v] !== j)) ||
        s.mode === 'loom' && !fitsLoom(l.loom!, s.spools) ||
        s.mode === 'crossing' && (l.town!.walls[s.at] !== 0 || s.found > l.town!.stops.length || s.arrived > slot.tick || s.rain >= 2 ** s.found ||
          l.town!.phase[s.at] !== -1 && l.town!.phase[s.at] !== s.weather) ||
        s.mode === 'carry' && !fitsRoom(l.room!, s) ||
        s.mode === 'ledger' && (s.allocations.length > l.book!.slips.length || balances(l.book!, s).some(n => n < 0)) ||
        s.mode === 'current' && (s.row > l.course!.rows.length || s.stars > s.row || Math.abs(s.x) > 0.84) ||
        s.mode === 'undertow' && (s.row > l.course!.rows.length || s.stars > s.row || s.phase > 1) ||
        s.mode === 'ribbon' && !fitsRibbon(l.ribbon!, s, slot.tick) ||
        s.mode === 'duet' && !fitsDuet(l.duet!, s) ||
        s.mode === 'breath' && (s.beats > l.rhythm.beats.length || s.streak > s.beats || s.last > slot.tick) ||
        s.mode === 'weave' && (s.bits >= 2 ** (l.width ** 2) || s.moves.some(i => i >= l.width ** 2)) ||
        s.mode === 'table' && (s.meals > l.dishes.length || s.meals > s.row || Math.abs(s.x) > 0.84) ||
        s.mode === 'knot' && (s.rings > l.turns.length || s.tension < 0 || s.tension >= 1 || Math.abs(s.turn) > Math.PI) ||
        s.mode === 'unwind' && !fitsWheel(l.wheel!, s) ||
        s.mode === 'prism' && (s.lights.length > l.targets.length || s.lights.some((v, j) => v !== l.targets[l.targets.length - s.lights.length + j])) ||
        s.mode === 'maze' && s.lights.some(v => !l.board!.lights.includes(v)) ||
        s.mode === 'shoal' && (s.size < 0.01 || s.size > 0.2 || s.eaten > l.quota || Math.hypot(s.x, s.y) > 1 ||
          s.cells.length !== 22 + 3 * l.rank || s.cells.some(c => c.size <= 0 || c.size > 0.2 ||
            Math.hypot(c.x, c.y) > 1.1 || Math.hypot(c.vx, c.vy) > 0.5)))
      throw Error('Invalid checkpoint geometry');
    const complete = s.mode === 'street' ? false : s.mode === 'maze' ? !s.lights.length && s.at === l.board!.target :
      s.mode === 'island' ? progress(l, s) === 1 && s.at === l.board!.target :
      s.mode === 'shoal' ? done && s.eaten === l.quota : progress(l, s, slot.tick) >= 1;
    if (slot.phase !== 'ending' && complete !== done) throw Error('Inconsistent checkpoint phase');
  }
  return parsed;
}

export class Journey {
  private save: Save = { version: 1, current: 0, unlocked: 0, elapsed: 0, slots: {}, failures: 0, order, revisions,
    pageMs: {},
    settings: { sound: true, reduceMotion: false, assist: false, leftHanded: false } };
  private custom?: StoryPage;
  private original?: Save;
  private lastSample?: number;
  private samplePageId?: string;
  private retry = false;
  private branch: Slot['choices'] = {};
  private yaw = 0;
  private held: Input = { ...neutral };
  private impulse?: { x: number; y: number; left: number };
  readonly driver: boolean;
  paused = false;
  phase: Slot['phase'] = 'ready';
  transition = 0;
  round: Round;
  storageError = '';
  onChange = () => {};
  onCue = (_cue: Cue) => {};
  onSave = (_save: Save) => {};
  onStats = (): unknown => null;
  constructor(driver = false, private readonly clock = () => performance.now()) {
    this.driver = driver;
    this.round = this.fresh();
    this.save.slots[this.page.id] = this.snapshot();
  }
  get settings() { return this.save.settings; }
  get preview() { return !!this.original; }
  get unlocked() { return this.save.unlocked; }
  get elapsed() { return this.save.elapsed; }
  get activeMs() {
    if (this.driver) return this.elapsed * 1000 / 60;
    const delta = this.lastSample === undefined ? 0 : Math.max(0, this.clock() - this.lastSample);
    return (this.save.activeMs ?? 0) + delta;
  }
  get bookmark() { return this.save.bookmark?.id; }
  private sample(active: boolean) {
    if (this.driver) return;
    const now = this.clock();
    const delta = this.lastSample === undefined ? 0 : Math.max(0, now - this.lastSample);
    this.save.activeMs = (this.save.activeMs ?? 0) + delta;
    if (delta && this.samplePageId) {
      const durations = this.save.pageMs ??= {};
      durations[this.samplePageId] = (durations[this.samplePageId] ?? 0) + delta;
    }
    this.lastSample = active ? now : undefined;
    this.samplePageId = active ? this.page.id : undefined;
  }
  activity() {
    if (this.driver || this.paused || this.phase === 'ending') return;
    this.sample(true);
  }
  get current() { return this.save.current; }
  get page() { return this.custom ?? resolvePage(pages[this.current], this.branch); }
  pageAt(i: number) { return resolvePage(pages[i], this.save.slots[pages[i].id]?.choices ?? this.branch); }
  available(id: string) { return !!this.save.slots[id] && !this.save.slots[id].unvisited; }
  private get street() {
    const parent = this.page.address?.street;
    const stage = parent ? this.save.slots[parent]?.stage : this.round.stage;
    if (stage?.mode !== 'street') return;
    const hub = parent ? pages[positions.get(parent)!] : this.page;
    return { hub, stage };
  }
  get letters() {
    return pages.flatMap(page => {
      const s = this.save.slots[page.id]?.stage;
      if (!page.houses || s?.mode !== 'street') return [];
      return s.done.map(i => ({ street: page.title, name: page.houses![i].name, text: page.houses![i].letter }));
    });
  }
  get chapter() { return chapters[this.page.chapter]; }
  get flatRoom() { return this.page.mode === 'carry' && !!this.settings.flatRooms; }
  get canOrbit() { return !this.flatRoom && (dimension(this.page.mode) >= 3 || storyDimension(this.page) >= 3); }
  get cameraYaw() { return this.yaw; }
  rotateCamera(delta: number) {
    if (this.canOrbit && Number.isFinite(delta)) this.yaw = angle(this.yaw + delta);
  }
  get decisions() { return { ...this.branch }; }
  get progression() {
    const sequence = pages.map(page => resolvePage(page, this.branch));
    return progressionFor(this.page, this.current, sequence);
  }
  get travelling() { return this.transition > 0; }
  get dimensionShift(): DimensionShift | undefined {
    if (!this.travelling || this.retry) return;
    const switched = this.transition <= transitionTicks / 2;
    const fromIndex = switched ? this.current - 1 : this.current;
    const toIndex = switched ? this.current : this.current + 1;
    if (fromIndex < 0 || toIndex >= pages.length) return;
    const from = storyDimension(this.pageAt(fromIndex));
    const to = storyDimension(this.pageAt(toIndex));
    return to > from ? { from, to, progress: (transitionTicks - this.transition) / transitionTicks } : undefined;
  }
  get continuous() {
    if (this.travelling) return true;
    if (this.phase === 'choice' || this.phase === 'ending') return false;
    if (this.impulse || this.held.x || this.held.y || this.held.action || this.held.turn || this.held.tap !== undefined) return true;
    if (this.phase === 'ready') return !this.settings.reduceMotion && ['current', 'undertow', 'prism'].includes(this.page.mode);
    if (this.round.tick < 360 || this.round.hurt || this.round.glow) return true;
    if (this.round.stage.mode === 'duet') return this.round.stage.slide > 0;
    if (this.page.mode === 'knot') return this.round.stage.mode === 'knot' && this.round.stage.tension > 0;
    if (this.round.stage.mode === 'unwind')
      return !!(this.round.stage.hop || this.round.stage.offset || this.round.stage.coast);
    if (this.round.stage.mode === 'crossing') return this.round.tick < this.round.stage.arrived + 360;
    return !['maze', 'island', 'weave', 'carry', 'ledger', 'loom', 'album', 'score', 'mirror', 'street', 'calendar'].includes(this.page.mode);
  }
  get fraction() { return progress(this.round.map, this.round.stage, this.round.tick); }
  get storyLine() {
    const { id, line } = this.page;
    const { stage, map } = this.round;
    if (stage.mode === 'street') {
      const house = map.houses![stage.at];
      return stage.done.includes(stage.at) ? house.letter : stage.done.length ? pages[positions.get(house.start)!].line : line;
    }
    if (stage.mode === 'crossing' && stage.found > 0) return map.town!.stops[stage.found - 1][1];
    switch (id) {
      case 'campus-1': return this.branch.exam === 0 ? '造桥岛的第一夜，翻一个身就有一艘船靠岸。'
        : this.branch.exam === 1 ? '补光坊送来一箱褪色的街。我提起第一张，认出了伞铺的窗。' : line;
      case 'work-1': return this.branch.debt === 0 ? '月契薄了一页。车窗里，家乡的站台却越来越远。'
        : this.branch.debt === 1 ? '归航票只剩半截。临行前，你往我口袋里塞了两颗橘子大小的太阳。' : line;
      case 'winter-2': return this.branch.yard === 0 ? '阿禾寄来一张明信片。背面，那艘纸船终于到了海边。'
        : this.branch.yard === 1 ? '阿禾寄来一张明信片。屋顶看雨的塔，还留着我的座位。' : line;
      case 'stone-3': return this.branch.daughter === 1 ? '女儿对着那块无字的石头，哼起了那首走调的歌。石头记得第二段。' : line;
      case 'school-1': return this.branch.yard === 1 ? '从看雨塔上能望见纸岛。路只有一指长，走起来却要整整六年。' : line;
      case 'high-1': return this.branch.voice === 0 ? '守灯人分给我们一盏灯。往后，有人敲门，我和阿禾就去听。'
        : this.branch.voice === 1 ? '阿禾的家人给我回了信。我把信折成一盏灯，带进倒数之塔。' : line;
      default: return line;
    }
  }
  private fresh(stored?: Slot['stage']) {
    const round = new Round(makeLevel(this.page, this.branch, stored), cue => this.onCue(cue));
    if (round.stage.mode === 'album') {
      const id = this.page.source ?? '';
      const origin = this.save.slots[id]?.stage;
      round.stage.rain = this.save.memories?.[id]?.rain ?? (origin?.mode === 'crossing' ? origin.rain : 0);
      round.stage.rain &= (1 << round.map.memory!.stops.length) - 1;
    }
    return round;
  }
  memories() {
    const active = this.round.stage;
    return pages.flatMap(page => {
      if (page.mode !== 'crossing' || !page.stops) return [];
      const slot = this.save.slots[page.id]?.stage;
      const record = this.save.memories?.[page.id] ?? (slot?.mode === 'crossing' ? slot : undefined);
      const solving = active.mode === 'album' && this.page.source === page.id;
      if (!record && !solving) return [];
      const rain = solving ? active.rain : record!.rain;
      return [{ id: page.id, title: page.title, chapter: chapters[page.chapter].title,
        items: page.stops.slice(0, solving ? page.stops.length : record!.found).map(([name, text], i) =>
          ({ name, text, weather: (rain >> i) & 1 })) }];
    }).filter(entry => entry.items.length);
  }
  private snapshot(): Slot {
    const { tick, stage, shield, health, cooldown, hurt, glow, repeat, lastDirection } = this.round;
    return { id: this.page.id, phase: this.phase, tick, stage: structuredClone(stage), shield, health, cooldown,
      hurt, glow, repeat, lastDirection, choices: { ...this.branch } };
  }
  persist() {
    if (this.retry || (this.travelling && this.transition > transitionTicks / 2)) return;
    this.sample(this.lastSample !== undefined && !this.paused && this.phase !== 'ending');
    this.save.slots[this.page.id] = this.snapshot();
    if (!this.preview) this.onSave(this.save);
  }
  export() {
    if (this.preview) throw Error('Preview sessions do not write player saves');
    this.persist();
    return structuredClone(this.save);
  }
  import(data: unknown) {
    this.save = checkedSave(data);
    this.lastSample = undefined;
    this.original = undefined;
    this.load(this.save.current);
  }
  private load(i: number, restart = false, custom?: StoryPage) {
    this.yaw = 0;
    this.save.current = i;
    this.custom = custom;
    const stored = this.save.slots[pages[i].id];
    if (stored && !this.preview) this.branch = { ...stored.choices };
    this.round = this.fresh(!restart && !this.preview ? stored?.stage : undefined);
    this.phase = 'ready';
    if (stored && !this.preview) {
      if (!restart) {
        const { id, phase, choices, ...round } = structuredClone(stored);
        Object.assign(this.round, round);
        this.phase = phase;
      }
    }
    this.retry = this.paused = false;
    this.transition = 0;
    this.impulse = undefined;
    this.held = { ...neutral };
    this.persist();
    this.onChange();
  }
  restore(id: string, restart = false) {
    const i = pages.findIndex(p => p.id === id);
    if (i < 0 || i > this.unlocked || !this.available(id) || this.preview) throw Error('Checkpoint not unlocked');
    this.persist();
    if (this.save.bookmark?.id === id && !restart) return this.returnToBookmark();
    if (i < this.current && !this.save.bookmark)
      this.save.bookmark = structuredClone(this.save.slots[this.page.id]);
    this.load(i, restart);
  }
  returnToBookmark() {
    const slot = this.save.bookmark;
    if (!slot || this.preview) throw Error('No return point');
    this.persist();
    this.save.slots[slot.id] = slot;
    delete this.save.bookmark;
    this.load(order.indexOf(slot.id));
  }
  restart() { this.load(this.current, true, this.custom); }
  skipCurrent() {
    if (this.travelling) throw Error('Transition already in progress');
    if (this.phase === 'ending') throw Error('No next story page');
    if (this.paused) {
      this.sample(false);
      this.paused = false;
      this.impulse = undefined;
      this.held = { ...neutral };
    }
    this.persist();
    if (this.page.choice) this.branch[this.chapter.id] = 0;
    this.activity();
    this.transit(false);
  }
  private previewAt(id: string, decisions: Slot['choices'] = {}, override?: Partial<StoryPage>) {
    const i = pages.findIndex(p => p.id === id);
    if (i < 0) throw Error('Unknown story page');
    if (override?.mode === 'street' && !pages[i].houses) throw Error('Street previews require houses');
    if (!validDecisions(pages[i], decisions)) throw Error('Preview needs an earlier choice');
    const page = { ...resolvePage(pages[i], decisions), ...override };
    for (const mode of ['ribbon', 'duet'] as const)
      if (override?.[mode] && page.mode !== mode) throw Error(`Expected ${mode} mode`);
    if (override?.wheel && page.mode !== 'unwind') throw Error('Wheel overrides require unwind mode');
    if (override?.room) {
      if (page.mode !== 'carry') throw Error('Room overrides require carry mode');
      parseRoom(override.room);
    }
    if (!this.preview) {
      this.persist();
      this.original = structuredClone(this.save);
    }
    const original = this.original!;
    this.save = {
      ...structuredClone(original),
      slots: {}, memories: {}, bookmark: undefined, pageMs: {},
      settings: { ...original.settings }, current: i, unlocked: i, elapsed: 0, failures: 0
    };
    this.branch = { ...decisions };
    const address = pages[i].address;
    if (address) {
      const hub = pages[positions.get(address.street)!];
      this.save.slots[hub.id] = blank(hub, this.branch);
    }
    this.load(i, true, page);
  }
  endPreview() {
    if (!this.original) throw Error('No preview active');
    this.save = this.original;
    this.original = undefined;
    this.load(this.current);
  }
  selectLevel(id: string, decisions?: Slot['choices']) {
    const i = pages.findIndex(page => page.id === id);
    if (i < 0) throw Error('Unknown story page');
    const allowed = new Set(chapters.slice(0, pages[i].chapter).filter(chapter => chapter.choice).map(chapter => chapter.id));
    const supplied = decisions ? Object.keys(decisions) : [];
    if (supplied.some(key => !allowed.has(key))) throw Error('Preview needs an earlier choice');
    const branch = Object.fromEntries(Array.from(allowed, key => [key, decisions?.[key] ?? this.branch[key] ?? 0]));
    this.previewAt(id, branch);
  }
  private route(decisions: Slot['choices'] = {}, scope = chapters.length) {
    if (Object.keys(decisions).some(key => !chapters.slice(0, scope).some(item => item.choice && item.id === key)))
      throw Error('Catalog needs an earlier choice');
    const path = { ...this.branch, ...decisions };
    return { path, sequence: pages.map(page => resolvePage(page, path)) };
  }
  levels(chapter?: string, decisions?: Slot['choices']) {
    const scope = chapter === undefined ? chapters.length : chapters.findIndex(item => item.id === chapter);
    if (scope < 0) throw Error('Unknown story chapter');
    const { path, sequence } = this.route(decisions, scope);
    const records = this.original ?? this.save;
    const selected = chapter ? pages.filter(page => page.chapter === scope) : pages;
    return selected.map(base => {
      const i = positions.get(base.id)!;
      const page = sequence[i];
      const sameRoute = i === this.current && chapters.slice(0, base.chapter).every(c =>
        !c.choice || (path[c.id] ?? 0) === (this.branch[c.id] ?? 0));
      return {
        id: base.id, title: page.title, chapter: chapters[base.chapter].id,
        chapterIndex: base.chapter, chapterTitle: chapters[base.chapter].title, age: chapters[base.chapter].age,
        part: base.part, mode: page.mode, dimension: dimension(page.mode), storyDimension: storyDimension(page),
        challenge: page.challenge,
        progression: progressionFor(page, i, sequence),
        variant: base.alternate && { chapter: base.alternate.chapter, option: path[base.alternate.chapter] ?? 0 },
        unlocked: !!records.slots[base.id] && !records.slots[base.id].unvisited,
        current: !this.preview && sameRoute,
        preview: this.preview && sameRoute
      };
    });
  }
  pause(value: boolean) {
    if (value) this.sample(false);
    this.paused = value;
    if (!value && this.phase !== 'ending') this.activity();
    this.impulse = undefined;
    this.held = { ...neutral };
    if (value) this.persist();
    this.onChange();
  }
  configure(patch: Partial<Save['settings']>) {
    Object.assign(this.settings, patch);
    this.persist();
    this.onChange();
  }
  private transit(retry: boolean) {
    this.retry = retry;
    this.transition = transitionTicks;
    this.onCue(retry ? 'retry' : 'clear');
    this.onChange();
  }
  choose(option: 0 | 1) {
    if (this.phase !== 'choice' || this.paused || this.travelling) throw Error('No choice available');
    this.branch[this.chapter.id] = option;
    this.onCue('choice');
    this.transit(false);
  }
  private switchPage() {
    this.yaw = 0;
    if (this.retry) {
      this.save.failures++;
      this.load(this.current, true, this.custom);
    } else {
      const street = this.street;
      let next = this.current + 1;
      if (street && this.round.stage.mode === 'street') {
        this.save.slots[this.page.id] = this.snapshot();
        const houses = street.hub.houses!;
        next = street.stage.done.length === houses.length ? positions.get(houses[houses.length - 1].end)! + 1 :
          positions.get(houses[street.stage.at].start)!;
      } else if (street && this.page.address && this.page.quest!.step === this.page.quest!.count) {
        const { hub, stage } = street, houses = hub.houses!;
        if (!stage.done.includes(this.page.address.house)) stage.done.push(this.page.address.house);
        if (stage.done.length === houses.length) next = positions.get(houses[houses.length - 1].end)! + 1;
        else {
          stage.at = houses.findIndex((_, i) => !stage.done.includes(i));
          next = positions.get(hub.id)!;
        }
      }
      if (next >= pages.length) {
        this.phase = 'ending';
        this.persist();
      } else {
        if (!this.preview) for (let i = this.unlocked + 1; i < next; i++) {
          const page = resolvePage(pages[i], this.branch);
          this.save.slots[page.id] = { ...blank(page, this.branch), unvisited: true };
        }
        this.save.unlocked = Math.max(this.unlocked, next);
        this.save.current = next;
        this.custom = undefined;
        this.impulse = undefined;
        this.phase = 'ready';
        this.held = { ...neutral };
        this.round = this.fresh();
        if (street && this.page.id === street.hub.id) this.round.stage = structuredClone(street.stage);
        this.persist();
      }
    }
    this.transition = transitionTicks / 2;
    this.onChange();
  }
  hold(input: Input) { this.held = { ...input }; }
  gesture(input: Input) {
    this.activity();
    if (!input.x && !input.y && (this.held.x || this.held.y) && !this.impulse && !this.round.repeat &&
        ['maze', 'island', 'weave', 'carry', 'ledger', 'prism', 'crossing', 'loom', 'album', 'score', 'mirror', 'street', 'calendar', 'unwind', 'duet'].includes(this.page.mode))
      this.impulse = { x: this.held.x, y: this.held.y, left: 1 };
    this.held = { ...input, action: input.action || this.held.action, tap: input.tap ?? this.held.tap,
      turn: (input.turn ?? 0) + (this.held.turn ?? 0) };
  }
  swipe(x: number, y: number) {
    const mode = this.page.mode;
    this.impulse = { x, y, left: mode === 'current' || mode === 'table' ? 20 : mode === 'shoal' || mode === 'knot' ? 25 : 1 };
  }
  step(input: Input = this.held) {
    if (this.paused) return;
    if (this.transition) {
      if (--this.transition === transitionTicks / 2) this.switchPage();
      else if (!this.transition) this.onChange();
      return;
    }
    if (this.phase === 'choice' || this.phase === 'ending') return;
    if (this.impulse) {
      input = { ...input, x: this.impulse.x, y: this.impulse.y };
      if (!--this.impulse.left) this.impulse = undefined;
    }
    if (this.phase === 'ready') {
      if (!input.action && !input.x && !input.y && !input.turn && input.tap === undefined) return;
      this.phase = 'play';
      this.onChange();
      if (this.round.stage.mode === 'breath') input = neutral;
    }
    const complete = this.round.step(input);
    const stage = this.round.stage;
    if (stage.mode === 'crossing' && stage.arrived === this.round.tick) {
      const records = this.save.memories ??= {};
      const old = records[this.page.id];
      const previous = (old?.rain ?? 0) & ~((1 << stage.found) - 1);
      records[this.page.id] = { found: Math.max(stage.found, old?.found ?? 0), rain: previous | stage.rain };
    }
    this.held.action = false;
    this.held.tap = undefined;
    this.held.turn = undefined;
    this.save.elapsed++;
    if (this.round.health <= 0) {
      if (this.settings.assist) this.round.health = 2;
      else { this.transit(true); return; }
    }
    if (complete) {
      if (this.page.choice) {
        this.phase = 'choice';
        this.onCue('choice');
        this.persist();
        this.onChange();
      } else this.transit(false);
    } else if (this.round.tick % 180 === 0 || this.round.tick === 1 ||
        this.round.stage.mode === 'crossing' && this.round.stage.arrived === this.round.tick) this.persist();
  }
  state() {
    const r = this.round;
    return { id: this.page.id, title: this.page.title, chapter: this.chapter.title, dimension: dimension(this.page.mode),
      storyDimension: storyDimension(this.page),
      camera: { yaw: this.yaw, orbit: this.canOrbit, flatRoom: this.flatRoom },
      bridgeOpen: r.stage.mode === 'carry' && r.map.room!.bridges.length
        ? bridgeOpen(r.map.room!, r.stage.boxes) : undefined,
      dimensionShift: this.dimensionShift,
      phase: this.phase, paused: this.paused, preview: this.preview, transition: this.transition, tick: r.tick, elapsed: this.elapsed,
      endingSkipped: this.phase === 'ending' ? this.fraction < 1 : undefined,
      activeMs: this.activeMs, bookmark: this.bookmark, quest: this.page.quest && { ...this.page.quest },
      address: this.page.address && { ...this.page.address },
      health: r.health, shield: r.shield, cooldown: r.cooldown, progress: this.fraction,
      unlocked: this.unlocked, failures: this.save.failures, choices: this.decisions,
      choice: this.phase === 'choice' ? this.page.choice : undefined,
      progression: this.progression, stage: structuredClone(r.stage) };
  }
  story(decisions?: Slot['choices']) {
    const { sequence } = this.route(decisions);
    return structuredClone(chapters).map(chapter => ({
      ...chapter,
      pages: chapter.pages.map(page => {
        const index = positions.get(page.id)!;
        const selected = sequence[index];
        const { title, line, mode, challenge } = selected;
        return { ...page, title, line, mode, challenge,
          dimension: dimension(mode), storyDimension: storyDimension(selected),
          progression: progressionFor(selected, index, sequence) };
      })
    }));
  }
  pacing(decisions?: Slot['choices']) {
    const { sequence } = this.route(decisions);
    const pageMs = { ...this.save.pageMs };
    if (!this.driver && this.lastSample !== undefined && this.samplePageId) {
      const now = this.clock();
      const delta = Math.max(0, now - this.lastSample);
      pageMs[this.samplePageId] = (pageMs[this.samplePageId] ?? 0) + delta;
    }
    const design = expectedPacing(chapters, sequence);
    const durations = design.pages.map((page, index) => ({
      ...page, activeMs: pageMs[page.id] ?? 0,
      progression: progressionFor(sequence[index], index, sequence)
    }));
    return {
      source: this.driver ? 'fixed-step-driver' : 'active-player-clock',
      totalMs: this.driver ? this.save.activeMs ?? 0 : this.activeMs,
      simulatedMs: this.driver ? this.elapsed * 1000 / 60 : null,
      pageDurationsAvailable: Object.keys(pageMs).length > 0,
      chapters: chapters.map((chapter, i) => {
        const entries = durations.filter(page => pages[positions.get(page.id)!].chapter === i);
        return {
          id: chapter.id, title: chapter.title, age: chapter.age, pages: entries.length,
          trackedPages: entries.filter(page => page.activeMs > 0).length,
          expectedMs: design.chapters[i].expectedMs,
          activeMs: entries.reduce((sum, page) => sum + page.activeMs, 0)
        };
      }),
      expected: { targetMs: design.targetMs, targetHours: design.targetHours,
        totalMs: design.totalMs, totalHours: design.totalHours, targetDeltaMs: design.targetDeltaMs },
      pages: durations
    };
  }
  execute(value: unknown) {
    const result = api.safeParse(value);
    if (!result.success) return { ok: false, error: { code: 'invalid', message: result.error.issues[0].message } };
    const cmd = result.data;
    try {
      switch (cmd.op) {
        case 'capabilities': return { ok: true, data: {
          version: 1, fps: 60, driver: this.driver,
          commands: api.options.map(a => a.shape.op.value),
          schema: z.toJSONSchema(api, { reused: 'ref', io: 'input' }),
          story: {
            chapters: chapters.length, pages: pages.length, levels: pages.length,
            choices: chapters.filter(chapter => chapter.choice).map(chapter => chapter.id),
            dimensions: [1, 2, 3, 4], progression: true,
            roomTiles: Object.fromEntries([
              ['~', floorNames.ice],
              ...[...arrows].map(arrow => [arrow, floorNames.wind]),
              ['O', floorNames.fold],
              ['=', floorNames.bridge]
            ]),
            dimensionArc: chapters.map((chapter, index) => ({
              chapter: chapter.id, dimension: storyDimension({ chapter: index })
            })),
            modes: Array.from(new Set(pages.map(page => page.mode)))
          },
          features: {
            automaticSave: true, checkpoints: true, branching: true,
            levelPreview: true, levelSelection: true, levelProgression: true,
            skipCurrent: true, pacingTelemetry: true, pacingPlan: true,
            touchAndKeyboard: true, cameraOrbit: true
          }
        } };
        case 'game.pacing': return { ok: true, data: this.pacing(cmd.decisions) };
        case 'game.story': return { ok: true, data: this.story(cmd.decisions) };
        case 'game.levels': return { ok: true, data: this.levels(cmd.chapter, cmd.decisions) };
        case 'game.memories': return { ok: true, data: this.memories() };
        case 'game.letters': return { ok: true, data: this.letters };
        case 'game.observe': return { ok: true, data: { ...this.state(), map: structuredClone(this.round.map),
          stats: this.onStats(), settings: { ...this.settings }, text: this.storyLine } };
        case 'game.input': this.activity(); this.hold({ ...neutral, ...cmd.input }); break;
        case 'game.step':
          if (!this.driver) throw Error('Fixed stepping requires a driver session');
          if (cmd.input) this.hold({ ...neutral, ...cmd.input });
          for (let i = 0; i < cmd.frames; i++) this.step();
          break;
        case 'game.state': break;
        case 'game.pause': this.pause(true); break;
        case 'game.resume': this.pause(false); break;
        case 'game.restart': this.restart(); break;
        case 'game.skip': this.skipCurrent(); break;
        case 'game.choose': this.choose(cmd.option); break;
        case 'game.level.select': this.selectLevel(cmd.id, cmd.decisions); break;
        case 'game.level.exit': this.endPreview(); break;
        case 'game.settings': this.configure(cmd.patch); break;
        case 'game.camera':
          if (!this.canOrbit) throw Error('No orbiting camera in this view');
          this.yaw = cmd.yaw;
          break;
        case 'save.export': return { ok: true, data: this.export() };
        case 'save.list': return { ok: true, data: Object.values(this.save.slots).filter(s => !s.unvisited).map(({ id, tick, phase }) => ({ id, tick, phase })) };
        case 'save.load': this.restore(cmd.id, cmd.restart); break;
        case 'save.return': this.returnToBookmark(); break;
        case 'save.import': this.import(cmd.save); break;
        case 'test.end': this.endPreview(); break;
        case 'test.start': {
          if (!this.driver) throw Error('Level previews require a driver session');
          const decisions = cmd.decisions ?? {};
          this.previewAt(cmd.id, decisions, cmd.override);
          break;
        }
      }
      return { ok: true, data: this.state() };
    } catch (error) {
      return { ok: false, error: { code: 'conflict', message: String(error) } };
    }
  }
}
