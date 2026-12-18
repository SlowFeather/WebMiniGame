import { ComponentSystem } from './ComponentSystem';
import { Component } from './Component';
import { EventSystem, EventTiming } from './EventSystem';
import { ResourceManager } from './ResourceManager';
import { Time } from './Time';
import { GameObject } from './GameObject';
import type { RenderSystem } from '../system/RenderSystem';

interface SystemGroup {
  system: ComponentSystem;
  types: string[];
  members: Set<Component>;
  snapshot?: Component[];
}

// 组件工厂注册表
type ComponentConstructor = new () => Component;
const componentRegistry = new Map<string, ComponentConstructor>();

// 注册组件类型（用于序列化/反序列化）
export function registerComponentType(typeName: string, constructor: ComponentConstructor): void {
  componentRegistry.set(typeName, constructor);
}

// 获取组件构造函数
export function getComponentConstructor(typeName: string): ComponentConstructor | undefined {
  return componentRegistry.get(typeName);
}

export class Engine {
  private static _instance: Engine;
  private systems = new Map<string, ComponentSystem>();
  private groups: SystemGroup[] = [];
  private componentMap = new Map<string, Set<Component>>();
  private activeComponentsCache = new Map<string, Set<Component>>();
  private componentTypes = new Map<Component, string[]>();
  private gameObjects = new Map<number, GameObject>();
  private running = false;
  private animationFrameId: number | null = null;
  
  // 性能监控
  private performanceMonitoring = false;
  private lastReport = 0;
  private inFrame = false;
  private requested = false;
  private sleeping = true;
  
  public readonly eventSystem = EventSystem.instance;
  public readonly resourceManager = ResourceManager.instance;
  public readonly time = Time.instance;

  private constructor() {
    this.setupHotReload();
    this.eventSystem.onFrameRequested = () => this.requestFrame();
  }

  static get instance(): Engine {
    if (!this._instance) {
      this._instance = new Engine();
    }
    return this._instance;
  }

  // 注册系统
  registerSystem(systemName: string, system: ComponentSystem): void {
    const old = this.systems.get(systemName);
    if (old === system) return;
    if (old) {
      old.onDestroy();
      this.groups = this.groups.filter(group => group.system !== old);
    }
    this.systems.set(systemName, system);
    const group: SystemGroup = { system, types: system.getComponentTypes(), members: new Set() };
    for (const type of group.types) {
      for (const component of this.activeComponentsCache.get(type) ?? []) {
        if (system.accepts(component)) group.members.add(component);
      }
    }
    this.groups.push(group);
    this.groups.sort((a, b) => a.system.getPriority() - b.system.getPriority());
    system.onInit();
    this.requestFrame();
  }

  // 注册组件
  registerComponent(component: Component): void {
    const types = new Set([component.getTypeName()]);
    // Stable keys survive class name mangling in the production bundle.
    for (let ctor = component.constructor as typeof Component; ctor.componentTypeName;
         ctor = Object.getPrototypeOf(ctor)) {
      if (Object.prototype.hasOwnProperty.call(ctor, 'componentTypeName')) {
        types.add(ctor.componentTypeName);
      }
    }
    this.componentTypes.set(component, [...types]);
    for (const type of types) {
      if (!this.componentMap.has(type)) {
        this.componentMap.set(type, new Set());
        this.activeComponentsCache.set(type, new Set());
      }
      this.componentMap.get(type)!.add(component);
    }
    this.onComponentStateChanged(component);
  }

  // 注销组件
  unregisterComponent(component: Component): void {
    for (const type of this.componentTypes.get(component) ?? []) {
      this.componentMap.get(type)!.delete(component);
    }
    this.syncGroups(component, false);
    this.componentTypes.delete(component);
  }

  // 组件状态改变时更新缓存
  onComponentStateChanged(component: Component): void {
    this.syncGroups(component, component.enabled && component.gameObject.isActiveInHierarchy());
  }

  private syncGroups(component: Component, active: boolean): void {
    const types = this.componentTypes.get(component);
    if (!types) return;
    for (const type of types) {
      const cache = this.activeComponentsCache.get(type)!;
      if (active) cache.add(component);
      else cache.delete(component);
    }
    for (const group of this.groups) {
      if (!group.types.some(type => types.includes(type))) continue;
      const included = active && group.system.accepts(component);
      if (group.members.has(component) === included) continue;
      if (included) group.members.add(component);
      else group.members.delete(component);
      group.snapshot = undefined;
    }
    this.requestFrame();
  }

  // 注册游戏对象
  registerGameObject(gameObject: GameObject): void {
    this.gameObjects.set(gameObject.id, gameObject);
  }

  // 注销游戏对象
  unregisterGameObject(gameObject: GameObject): void {
    this.gameObjects.delete(gameObject.id);
  }

  // 获取游戏对象
  getGameObject(id: number): GameObject | undefined {
    return this.gameObjects.get(id);
  }

  // 获取所有游戏对象
  getAllGameObjects(): GameObject[] {
    return Array.from(this.gameObjects.values());
  }

  // 查找游戏对象
  findGameObjectsByTag(tag: string): GameObject[] {
    return Array.from(this.gameObjects.values()).filter(go => go.tag === tag);
  }

  findGameObjectByName(name: string): GameObject | null {
    return Array.from(this.gameObjects.values()).find(go => go.name === name) || null;
  }

  // 获取组件数量
  getComponentCount(typeName: string): number {
    return this.componentMap.get(typeName)?.size || 0;
  }

  // 获取激活的组件数量
  getActiveComponentCount(typeName: string): number {
    return this.activeComponentsCache.get(typeName)?.size || 0;
  }

  // 获取所有组件
  getComponentsByType(typeName: string): Component[] {
    return Array.from(this.componentMap.get(typeName) ?? []);
  }

  // 获取激活的组件
  getActiveComponentsByType(typeName: string): Component[] {
    return Array.from(this.activeComponentsCache.get(typeName) ?? []);
  }

  // 获取系统
  getSystem<T extends ComponentSystem>(systemName: string): T | undefined {
    return this.systems.get(systemName) as T;
  }

  // 获取所有系统名称
  getSystemNames(): string[] {
    return Array.from(this.systems.keys());
  }

  // 获取组件统计
  getComponentStats(): { [key: string]: { total: number, active: number } } {
    const stats: { [key: string]: { total: number, active: number } } = {};
    for (const component of this.componentTypes.keys()) {
      const type = component.getTypeName();
      const entry = stats[type] ??= { total: 0, active: 0 };
      entry.total++;
      if (this.activeComponentsCache.get(type)?.has(component)) entry.active++;
    }
    return stats;
  }

  // 输出性能报告
  private outputPerformanceReport(): void {
    console.group('Engine Performance Report');
    console.log('FPS:', this.time.deltaTime > 0 ? Math.round(1 / this.time.deltaTime) : 0);
    console.log('GameObjects:', this.gameObjects.size);
    console.log('Component Stats:', this.getComponentStats());
    
    console.group('System Performance:');
    for (const [systemName, system] of this.systems) {
      const stats = system.getPerformanceStats();
      console.log(`${systemName}: avg ${stats.averageUpdateTime.toFixed(2)}ms, last ${stats.lastUpdateTime.toFixed(2)}ms`);
    }
    console.groupEnd();
    
    console.groupEnd();
  }

  // 主循环
  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastCleanupTime = this.lastReport = 0;
    this.lastFrameTime = undefined;
    this.time.reset();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.visibilityChanged);
    this.eventSystem.emit('engine:start');
    if (this.animationFrameId === null) this.loop();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibilityChanged);
    this.sleep();
    this.eventSystem.emit('engine:stop');
  }

  private sleep(): void {
    this.sleeping = true;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private visibilityChanged = (): void => {
    if (document.hidden) this.sleep();
    else this.requestFrame();
  };

  requestFrame(): void {
    if (!this.running || this.animationFrameId !== null) return;
    if (this.inFrame) {
      this.requested = true;
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.sleeping) {
      this.time.resume();
      this.lastFrameTime = undefined;
    }
    this.sleeping = false;
    this.animationFrameId = requestAnimationFrame(this.loop);
  }

  private lastCleanupTime = 0;
  private targetFPS = 120;
  private lastFrameTime?: number;

  setTargetFPS(fps: number): void {
    if (!Number.isFinite(fps) || fps <= 0) throw new RangeError('Invalid target FPS');
    this.targetFPS = fps;
    this.lastFrameTime = undefined;
  }

  getTargetFPS(): number { return this.targetFPS; }

  private loop = (timestamp?: number): void => {
    this.animationFrameId = null;
    if (!this.running || (typeof document !== 'undefined' && document.hidden)) return;
    if (timestamp !== undefined) {
      const interval = 1000 / this.targetFPS;
      const elapsed = timestamp - (this.lastFrameTime ?? timestamp - interval);
      if (elapsed + 0.5 < interval) {
        this.requestFrame();
        return;
      }
      this.lastFrameTime = timestamp - ((elapsed + 0.5) % interval - 0.5);
    }
    this.inFrame = true;
    this.sleeping = this.requested = false;
    this.time.update();
    const deltaTime = this.time.deltaTime;
    
    // 处理延迟事件
    this.eventSystem.processDeferredEvents(EventTiming.PRE_UPDATE);
    
    // 更新所有系统（按优先级顺序）
    let systemsUpdated = 0;
    for (const group of this.groups) {
      const { system, members } = group;
      if (members.size || system.updateWhenEmpty) {
        try {
          system.performUpdate(deltaTime, group.snapshot ??= Array.from(members));
          systemsUpdated++;
        } catch (error) {
          console.error(`Error updating system ${system.constructor.name}:`, error);
        }
      }
    }
    
    // 处理更新后的延迟事件
    this.eventSystem.processDeferredEvents(EventTiming.UPDATE);
    this.eventSystem.processDeferredEvents(EventTiming.POST_UPDATE);
    this.eventSystem.processDeferredEvents(EventTiming.RENDER);
    
    // 触发更新事件
    this.eventSystem.emit('engine:update', { deltaTime, systemsUpdated });
    
    // 定期清理过期事件（每10秒）
    if (this.time.totalTime - this.lastCleanupTime > 10) {
      this.eventSystem.cleanupExpiredEvents();
      this.lastCleanupTime = this.time.totalTime;
    }
    
    // 处理帧结束事件
    this.eventSystem.processDeferredEvents(EventTiming.END_FRAME);
    this.eventSystem.emit('engine:afterFrame');

    if (this.performanceMonitoring && this.time.totalTime - this.lastReport >= 1) {
      this.outputPerformanceReport();
      this.lastReport = this.time.totalTime;
    }
    this.inFrame = false;
    if (this.requested || this.eventSystem.needsFrame() ||
        this.groups.some(group => group.system.needsNextFrame(group.snapshot ??= Array.from(group.members)))) {
      this.requestFrame();
    } else {
      this.sleeping = true;
    }
  };

  // 清理
  clear(): void {
    this.stop();

    // 销毁所有游戏对象
    const gameObjectsToDestroy = Array.from(this.gameObjects.values());
    for (const gameObject of gameObjectsToDestroy) {
      gameObject.destroy();
    }
    this.gameObjects.clear();

    // 清理系统
    for (const system of this.systems.values()) {
      system.onDestroy();
    }
    this.systems.clear();
    this.groups = [];

    // 清理组件映射和缓存
    this.componentMap.clear();
    this.activeComponentsCache.clear();
    this.componentTypes.clear();

    // 清理资源
    this.resourceManager.clear();
    
    this.eventSystem.emit('engine:clear');
    this.eventSystem.clear();
  }

  // 热重启
  restart(): void {
    this.stop();
    this.eventSystem.emit('engine:restart');
    this.start();
  }

  // 强制渲染一帧
  forceRender(): void {
    for (const group of this.groups) {
      const render = group.system as RenderSystem;
      if (typeof render.renderNow !== 'function') continue;
      render.renderNow(group.snapshot ??= Array.from(group.members));
    }
  }

  // 设置热重载
  private setupHotReload(): void {
    if (typeof window !== 'undefined') {
      // 监听键盘事件
      window.addEventListener('keydown', (e) => {
        // Ctrl+R 热重启
        if (e.ctrlKey && e.key === 'r') {
          e.preventDefault();
          this.restart();
        }
        
        // F3 强制渲染
        if (e.key === 'F3') {
          e.preventDefault();
          this.forceRender();
        }
        
        // F4 切换性能监控
        if (e.key === 'F4') {
          e.preventDefault();
          this.performanceMonitoring = !this.performanceMonitoring;
          console.log('Performance monitoring:', this.performanceMonitoring);
        }
      });

      // 开发环境下的模块热替换支持
      if (typeof module !== 'undefined' && (module as any).hot) {
        (module as any).hot.accept(() => {
          console.log('Hot reload detected, restarting engine...');
          this.restart();
        });
      }
    }
  }

  // 调试信息
  getDebugInfo(): any {
    const systemStats: any = {};
    for (const [name, system] of this.systems) {
      systemStats[name] = system.getPerformanceStats();
    }

    const renderSystem = this.getSystem<RenderSystem>('Render') || this.getSystem<RenderSystem>('RenderSystem');
    
    return {
      running: this.running,
      sleeping: this.sleeping,
      systems: this.getSystemNames(),
      gameObjects: this.gameObjects.size,
      componentStats: this.getComponentStats(),
      systemPerformance: systemStats,
      renderStats: renderSystem?.getRenderStats?.(),
      time: {
        totalTime: this.time.totalTime,
        deltaTime: this.time.deltaTime,
        targetFPS: this.targetFPS,
        fps: !this.sleeping && this.time.deltaTime > 0 ? Math.round(1 / this.time.deltaTime) : 0
      }
    };
  }

  // 序列化引擎状态
  serialize(): string {
    const state = {
      gameObjects: Array.from(this.gameObjects.values()).map(go => go.serialize()),
      time: {
        startTime: this.time.startTime,
        totalTime: this.time.totalTime
      }
    };
    return JSON.stringify(state);
  }

  // 反序列化引擎状态
  deserialize(data: string): void {
    try {
      const state = JSON.parse(data);
      
      // 清理当前状态
      this.clear();
      
      // 恢复游戏对象
      if (state.gameObjects) {
        for (const goData of state.gameObjects) {
          GameObject.deserialize(goData);
        }
      }
      
      console.log('Engine state restored');
    } catch (error) {
      console.error('Failed to deserialize engine state:', error);
    }
  }
}
