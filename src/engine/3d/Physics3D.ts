import type * as Rapier from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three/webgpu';
import { Script } from '../components/Script';
import { ComponentSystem } from '../core/ComponentSystem';
import { Engine } from '../core/Engine';
import { Node3D } from './Node3D';

export type XYZ = [number, number, number];
export interface BodyOptions {
  type: 'dynamic' | 'fixed' | 'kinematic';
  shape: 'box' | 'sphere' | 'capsule' | 'cylinder';
  size?: XYZ;
  mass?: number;
  friction?: number;
  restitution?: number;
  sensor?: boolean;
  ccd?: boolean;
  velocity?: XYZ;
}
export interface Contact3D { a: string; b: string; started: boolean; sensor: boolean }
interface Binding {
  node: Node3D;
  body: Rapier.RigidBody;
  collider: Rapier.Collider;
  type: BodyOptions['type'];
}
const vector = ([x, y, z]: XYZ) => ({ x, y, z });
const tuple = (v: Rapier.Vector): XYZ => [v.x, v.y, v.z];
let initializing: Promise<typeof Rapier> | undefined;

/** World-space bodies drive root nodes. Visual children inherit the simulated pose. */
export class Physics3D extends ComponentSystem {
  readonly updateWhenEmpty = true;
  readonly fixedStep = 1 / 60;
  readonly world: Rapier.World;
  private queue: Rapier.EventQueue;
  private bindings = new Map<string, Binding>();
  private ids = new Map<number, string>();
  private remainder = 0;
  private playing = false;
  private pending = false;
  private disposed = false;
  private ticks = 0;
  private events: Contact3D[] = [];

  static async create(gravity: XYZ = [0, -9.81, 0]) {
    initializing ??= import(/* webpackChunkName: "rapier" */ '@dimforge/rapier3d-compat')
      .then(async api => { await api.init(); return api; });
    return new Physics3D(await initializing, gravity);
  }

  private constructor(private api: typeof Rapier, gravity: XYZ) {
    super();
    this.world = new api.World(vector(gravity));
    this.world.timestep = this.fixedStep;
    this.queue = new api.EventQueue(true);
  }

  getPriority() { return 100; }
  getComponentTypes() { return []; }
  setPlaying(value: boolean) {
    this.playing = value;
    if (value) Engine.instance.requestFrame();
    else this.remainder = 0;
  }
  setGravity(gravity: XYZ) {
    this.world.gravity = vector(gravity);
    for (const { body, type } of this.bindings.values()) if (type === 'dynamic') body.wakeUp();
    Engine.instance.requestFrame();
  }

  add(id: string, node: Node3D, options: BodyOptions) {
    if (!node.initialized || node.gameObject.parent) throw new Error('A body requires a root Node3D');
    const { position, quaternion, scale } = node.group;
    const size = options.size ?? scale.toArray();
    if (size.some(v => !Number.isFinite(v) || v <= 0)) throw new RangeError('Invalid collider size');
    const [x, y, z] = size.map(v => v / 2);
    const { RigidBodyDesc, ColliderDesc, ActiveEvents } = this.api;
    const desc = options.type === 'dynamic' ? RigidBodyDesc.dynamic() :
      options.type === 'fixed' ? RigidBodyDesc.fixed() : RigidBodyDesc.kinematicPositionBased();
    const r = Math.min(x, z);
    const shape = options.shape === 'box' ? ColliderDesc.cuboid(x, y, z) :
      options.shape === 'sphere' ? ColliderDesc.ball(Math.min(x, y, z)) :
      options.shape === 'cylinder' ? ColliderDesc.cylinder(y, r) :
      ColliderDesc.capsule(Math.max(0, y - r), Math.min(r, y));
    shape.setMass(options.mass ?? 1).setFriction(options.friction ?? 0.6)
      .setRestitution(options.restitution ?? 0.15).setSensor(!!options.sensor)
      .setActiveEvents(ActiveEvents.COLLISION_EVENTS);
    desc.setTranslation(position.x, position.y, position.z).setRotation(quaternion)
      .setCcdEnabled(!!options.ccd).setEnabled(node.enabled && node.gameObject.isActiveInHierarchy());
    if (options.velocity) desc.setLinvel(...options.velocity);
    this.remove(id);
    const body = this.world.createRigidBody(desc);
    const collider = this.world.createCollider(shape, body);
    this.bindings.set(id, { node, body, collider, type: options.type });
    this.ids.set(collider.handle, id);
    this.wake();
    return body;
  }

  remove(id: string) {
    const entry = this.bindings.get(id);
    if (!entry) return;
    this.ids.delete(entry.collider.handle);
    this.world.removeRigidBody(entry.body);
    this.bindings.delete(id);
    this.wake();
  }

  private wake() {
    this.pending = true;
    Engine.instance.requestFrame();
  }

  apply(id: string, mode: 'impulse' | 'velocity' | 'force' | 'move', value: XYZ) {
    const entry = this.bindings.get(id);
    if (!entry || entry.type !== (mode === 'move' ? 'kinematic' : 'dynamic'))
      throw new Error(`Body ${id} does not support ${mode}`);
    const { body } = entry;
    if (mode === 'impulse') body.applyImpulse(vector(value), true);
    if (mode === 'velocity') body.setLinvel(vector(value), true);
    if (mode === 'force') {
      body.resetForces(true);
      body.addForce(vector(value), true);
    }
    if (mode === 'move') body.setNextKinematicTranslation(vector(value));
    this.wake();
  }

  inspect(id: string) {
    const entry = this.bindings.get(id);
    if (!entry) return null;
    const { body } = entry;
    return { position: tuple(body.translation()), velocity: tuple(body.linvel()),
      sleeping: body.isSleeping(), enabled: body.isEnabled() };
  }

  stats() {
    return { playing: this.playing, ticks: this.ticks, bodies: this.bindings.size,
      gravity: tuple(this.world.gravity), events: this.events.slice() };
  }

  resetClock() {
    this.ticks = this.remainder = 0;
    this.events.length = 0;
  }

  raycast(origin: XYZ, direction: XYZ, distance: number) {
    const dir = new Vector3(...direction);
    if (!dir.lengthSq()) throw new Error('Ray direction cannot be zero');
    const ray = new this.api.Ray(vector(origin), dir.normalize());
    // Before the first simulation tick the world's broad phase is not populated yet.
    if (this.pending) {
      this.world.propagateModifiedBodyPositionsToColliders();
      let hit = null;
      for (const [id, { body, collider }] of this.bindings) {
        if (!body.isEnabled()) continue;
        const t = collider.castRay(ray, distance, true);
        if (t >= 0 && t <= distance) {
          distance = t;
          hit = { id, distance, point: tuple(ray.pointAt(distance)) };
        }
      }
      return hit;
    }
    const hit = this.world.castRay(ray, distance, true);
    return hit && { id: this.ids.get(hit.collider.handle), distance: hit.timeOfImpact,
      point: tuple(ray.pointAt(hit.timeOfImpact)) };
  }

  private syncActivity() {
    for (const [id, { node, body }] of this.bindings) {
      if (!node.initialized) { this.remove(id); continue; }
      const active = node.enabled && node.gameObject.isActiveInHierarchy();
      if (body.isEnabled() !== active) {
        body.setEnabled(active);
        if (active) body.wakeUp();
        this.pending = true;
      }
    }
  }

  needsNextFrame() {
    if (!this.playing) return false;
    if (this.pending) return true;
    for (const { type, body } of this.bindings.values()) {
      if (type === 'dynamic' && body.isEnabled() && !body.isSleeping()) return true;
    }
    return false;
  }

  update(dt: number) {
    this.syncActivity();
    if (!this.needsNextFrame()) return;
    this.remainder += Math.min(0.1, dt);
    while (this.remainder + 1e-9 >= this.fixedStep && this.playing) {
      this.remainder -= this.fixedStep;
      this.simulate();
    }
  }

  step() {
    this.syncActivity();
    this.simulate();
  }

  private simulate() {
    this.pending = false;
    this.world.step(this.queue);
    this.ticks++;
    for (const { node, body, type } of this.bindings.values()) {
      if (type === 'fixed' || !body.isEnabled()) continue;
      const p = body.translation(), q = body.rotation();
      const { position, quaternion } = node.group;
      if (position.x === p.x && position.y === p.y && position.z === p.z &&
          quaternion.x === q.x && quaternion.y === q.y && quaternion.z === q.z && quaternion.w === q.w) continue;
      position.set(p.x, p.y, p.z);
      quaternion.set(q.x, q.y, q.z, q.w);
      node.markDirty();
    }
    // Run user code outside Rapier's borrow of the WASM queue.
    const contacts: Contact3D[] = [];
    this.queue.drainCollisionEvents((first, second, started) => {
      const a = this.ids.get(first), b = this.ids.get(second);
      if (!a || !b) return;
      const sensor = this.bindings.get(a)!.collider.isSensor() || this.bindings.get(b)!.collider.isSensor();
      contacts.push({ a, b, started, sensor });
    });
    for (const event of contacts) {
      this.events.push(event);
      if (this.events.length > 64) this.events.shift();
      Engine.instance.eventSystem.emit('physics3d:contact', event);
      const { a, b, started, sensor } = event;
      const method = sensor ? (started ? 'onTriggerEnter' : 'onTriggerExit')
        : (started ? 'onCollisionEnter' : 'onCollisionExit');
      for (const [id, target] of [[a, b], [b, a]]) {
        const node = this.bindings.get(id)?.node, other = this.bindings.get(target)?.node;
        if (!node || !other) continue;
        for (const script of node.gameObject.getAllComponents()) {
          if (script instanceof Script && script.enabled) script[method]?.(other);
        }
      }
    }
  }

  onDestroy() {
    if (this.disposed) return;
    this.disposed = true;
    this.playing = false;
    this.bindings.clear();
    this.ids.clear();
    this.queue.free();
    this.world.free();
  }
}
