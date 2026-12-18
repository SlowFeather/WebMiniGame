import { z } from 'zod';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const number = z.number().min(-1e6).max(1e6);
const positive = z.number().min(0.0001).max(1e6);
const unit = z.number().min(0).max(1);
const vec = z.tuple([number, number, number]);
const scale = z.tuple([positive, positive, positive]);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const index = z.union([z.string().min(1).max(256), z.int().nonnegative()]);
const url = z.string().min(1).max(2048).regex(/^(?![a-zA-Z][\w+.-]*:|\/\/)[^\\\s]+$/)
  .describe('Same-origin asset path, relative to the page');
const material = z.strictObject({
  shading: z.enum(['npr', 'pbr']).optional(), color: color.optional(),
  metalness: unit.optional(), roughness: unit.optional(), emissive: color.optional()
});
const body = z.strictObject({
  type: z.enum(['fixed', 'dynamic', 'kinematic']), shape: z.enum(['box', 'sphere', 'capsule', 'cylinder']),
  size: scale.optional(), mass: positive.optional(), velocity: vec.optional(), sensor: z.boolean().optional(),
  restitution: unit.optional(), friction: z.number().min(0).max(10).optional(), ccd: z.boolean().optional()
});
const animation = z.strictObject({
  clip: index, repeat: z.boolean().optional(), speed: positive.optional(), fade: z.number().min(0).max(60).optional()
});
const lod = z.strictObject({
  distances: z.array(positive).min(1).max(4), hysteresis: z.number().min(0).max(0.9).optional()
});
export const objectSchema = z.strictObject({
  id, name: z.string().trim().min(1).max(100).optional(),
  kind: z.enum(['group', 'box', 'sphere', 'capsule', 'cylinder', 'cone', 'light', 'model', 'prefab']),
  parent: id.nullable().optional(), active: z.boolean().optional(),
  position: vec.optional(), rotation: vec.optional(), scale: scale.optional(),
  material: material.optional(), body: body.nullable().optional(), lod: lod.nullable().optional(),
  source: url.optional(), prefab: id.optional(), animation: animation.nullable().optional(),
  light: z.strictObject({ type: z.enum(['sun', 'point', 'sky']), color, intensity: number.nonnegative(),
    shadow: z.boolean().optional() }).optional()
});
const patch = objectSchema.omit({ id: true, kind: true }).partial();
export const objectsSchema = z.array(objectSchema).max(5000);
const chunk = z.strictObject({
  id, center: vec, radius: positive, margin: number.nonnegative().optional(),
  source: url.optional(), objects: objectsSchema.optional()
});
const camera = z.strictObject({ position: vec, target: vec, fov: z.number().min(10).max(120).optional() });
const viewport = z.strictObject({
  tool: z.enum(['select', 'translate', 'rotate', 'scale']).optional(),
  grid: z.boolean().optional(), snap: z.boolean().optional(), frame: z.enum(['home', 'selection']).optional()
});
export type ViewportOptions = z.infer<typeof viewport>;
const settings = z.strictObject({
  background: color.optional(), gravity: vec.optional(), quality: z.enum(['auto', 'eco', 'high']).optional(),
  fps: z.int().min(1).max(240).optional()
});
export const sceneSchema = z.strictObject({
  version: z.literal(1), name: z.string().trim().min(1).max(100),
  objects: objectsSchema, chunks: z.array(chunk).max(1000), camera, settings
});
const edit = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('object.create'), object: objectSchema }),
  z.strictObject({ op: z.literal('object.update'), id, patch }),
  z.strictObject({ op: z.literal('object.delete'), id }),
  z.strictObject({ op: z.literal('chunk.set'), chunk }),
  z.strictObject({ op: z.literal('chunk.delete'), id }),
  z.strictObject({ op: z.literal('camera.set'), camera }),
  z.strictObject({ op: z.literal('scene.settings'), settings }),
  z.strictObject({ op: z.literal('scene.rename'), name: z.string().trim().min(1).max(100) })
]);
const query = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('capabilities') }),
  z.strictObject({ op: z.literal('engine.stats') }),
  z.strictObject({ op: z.literal('engine.render') }),
  z.strictObject({ op: z.literal('scene.export') }),
  z.strictObject({ op: z.literal('scene.import'), scene: sceneSchema }),
  z.strictObject({ op: z.literal('scene.validate'), scene: sceneSchema }),
  z.strictObject({ op: z.literal('batch'), commands: z.array(edit).min(1).max(256) }),
  z.strictObject({ op: z.literal('history.undo') }),
  z.strictObject({ op: z.literal('history.redo') }),
  z.strictObject({ op: z.literal('object.list') }),
  z.strictObject({ op: z.literal('object.inspect'), id: z.string() }),
  z.strictObject({ op: z.literal('editor.select'), id: id.nullable() }),
  z.strictObject({ op: z.literal('editor.viewport'), options: viewport }),
  z.strictObject({ op: z.literal('camera.inspect') }),
  z.strictObject({ op: z.literal('chunk.list') }),
  z.strictObject({ op: z.literal('chunk.retry'), id }),
  z.strictObject({ op: z.literal('simulation.play') }),
  z.strictObject({ op: z.literal('simulation.pause') }),
  z.strictObject({ op: z.literal('simulation.reset') }),
  z.strictObject({ op: z.literal('simulation.step'), frames: z.int().min(1).max(600).optional() }),
  z.strictObject({ op: z.literal('physics.apply'), id: z.string(), mode: z.enum(['impulse', 'force', 'velocity', 'move']), value: vec }),
  z.strictObject({ op: z.literal('physics.raycast'), origin: vec, direction: vec, distance: positive }),
  z.strictObject({ op: z.literal('physics.status') }),
  z.strictObject({ op: z.literal('animation.play'), id: z.string(), ...animation.shape }),
  z.strictObject({ op: z.literal('animation.pause'), id: z.string() }),
  z.strictObject({ op: z.literal('animation.resume'), id: z.string() }),
  z.strictObject({ op: z.literal('animation.seek'), id: z.string(), seconds: number.nonnegative() }),
  z.strictObject({ op: z.literal('animation.pose'), id: z.string(), bone: index, rotation: vec })
]);

export type SceneFile = z.infer<typeof sceneSchema>;
export type SceneObject = z.infer<typeof objectSchema>;
export type SceneChunk = z.infer<typeof chunk>;
export type Edit = z.infer<typeof edit>;
export type Command = Edit | z.infer<typeof query>;
export type Reply = { ok: true; data: unknown } |
  { ok: false; error: { code: 'invalid' | 'conflict' | 'runtime'; message: string } };

const command = z.discriminatedUnion('op', [...edit.options, ...query.options]);
export function parseCommand(input: unknown) {
  const result = command.safeParse(input);
  if (result.success) return result.data;
  const first = result.error.issues[0];
  throw new TypeError(`${first.path.join('.')}: ${first.message}`);
}
export function describeCommands() {
  return {
    version: 1, units: { length: 'metres', time: 'seconds', rotation: 'XYZ radians', up: '+Y' },
    edits: edit.options.map(item => item.shape.op.value),
    commands: command.options.map(item => item.shape.op.value),
    schema: z.toJSONSchema(command, { reused: 'ref', io: 'input' })
  };
}

export function validateObjects(objects: SceneObject[], prefabs: readonly string[]) {
  const byId = new Map(objects.map(item => [item.id, item]));
  if (objects.length !== byId.size) throw new Error('Duplicate object ID');
  for (const item of objects) {
    const { id, kind, parent, body, lod, source, prefab, light, animation, material } = item;
    if (parent && body) throw new Error(`${id}: physics bodies must be root objects`);
    if ((kind === 'model') !== !!source) throw new Error(`${id}: model requires source`);
    if ((kind === 'prefab') !== !!prefab || (prefab && !prefabs.includes(prefab)))
      throw new Error(`${id}: unknown or missing prefab`);
    if ((kind === 'light') !== !!light) throw new Error(`${id}: invalid light configuration`);
    if (animation && kind !== 'model' && kind !== 'prefab') throw new Error(`${id}: no animation asset`);
    if (material && ['light', 'group', 'model', 'prefab'].includes(kind)) throw new Error(`${id}: material requires a primitive`);
    if (lod && (['light', 'group'].includes(kind) || lod.distances.some((d, i, a) => i > 0 && d <= a[i - 1])))
      throw new Error(`${id}: LOD requires a mesh and increasing distances`);
    let depth = 0;
    for (let p = parent; p;) {
      const ancestor = byId.get(p);
      if (!ancestor) throw new Error(`${id}: unknown parent ${p}`);
      if (p === id || ++depth > 128) throw new Error(`${id}: circular or excessively deep hierarchy`);
      p = ancestor.parent;
    }
  }
}

export function validateScene(scene: SceneFile, prefabs: readonly string[]) {
  validateObjects(scene.objects, prefabs);
  if (new Set(scene.chunks.map(c => c.id)).size !== scene.chunks.length) throw new Error('Duplicate chunk ID');
  for (const part of scene.chunks) {
    if (!!part.source === !!part.objects) throw new Error(`${part.id}: specify either source or objects`);
    if (part.objects) validateObjects(part.objects, prefabs);
  }
  if (scene.camera.position.every((v, i) => v === scene.camera.target[i])) throw new Error('Camera must be away from its target');
}

export function applyEdit(doc: SceneFile, cmd: Edit) {
  switch (cmd.op) {
    case 'object.create': doc.objects.push(cmd.object); break;
    case 'object.update': {
      const item = doc.objects.find(o => o.id === cmd.id);
      if (!item) throw new Error(`Unknown object: ${cmd.id}`);
      const { material, ...rest } = cmd.patch;
      if (material) item.material = { ...item.material, ...material };
      Object.assign(item, rest);
      break;
    }
    case 'object.delete': {
      if (!doc.objects.some(o => o.id === cmd.id)) throw new Error(`Unknown object: ${cmd.id}`);
      const removed = new Set([cmd.id]);
      for (const id of removed) for (const child of doc.objects) if (child.parent === id) removed.add(child.id);
      doc.objects = doc.objects.filter(item => !removed.has(item.id));
      break;
    }
    case 'chunk.set': doc.chunks = [...doc.chunks.filter(c => c.id !== cmd.chunk.id), cmd.chunk]; break;
    case 'chunk.delete':
      if (!doc.chunks.some(c => c.id === cmd.id)) throw new Error(`Unknown chunk: ${cmd.id}`);
      doc.chunks = doc.chunks.filter(c => c.id !== cmd.id);
      break;
    case 'camera.set': doc.camera = cmd.camera; break;
    case 'scene.settings': Object.assign(doc.settings, cmd.settings); break;
    case 'scene.rename': doc.name = cmd.name; break;
  }
}
