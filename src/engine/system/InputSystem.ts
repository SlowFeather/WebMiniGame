import { ComponentSystem } from '../core/ComponentSystem';
import { Component } from '../core/Component';
import { Engine } from '../core/Engine';
import { Vector2 } from '../core/Vector2';
import { Script } from '../components/Script';
import { RenderSystem } from './RenderSystem';
import { Canvas2DRenderContext } from '../core/RenderContext';

export class InputSystem extends ComponentSystem {
  getComponentTypes(): string[] {
    return []; // InputSystem doesn't process specific components
  }
  private keys: Map<string, boolean> = new Map();
  private mousePosition: Vector2 = Vector2.zero;
  private mouseButtons: Map<number, boolean> = new Map();
  private touches: Map<number, Touch> = new Map();
  private get renderSystem(): RenderSystem | undefined {
    return Engine.instance.getSystem<RenderSystem>('RenderSystem') ?? Engine.instance.getSystem<RenderSystem>('Render');
  }

  onInit(): void {
    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    // 键盘事件
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    
    // 鼠标事件
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    
    // 触摸事件
    window.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    window.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    window.addEventListener('touchend', this.handleTouchEnd, { passive: false });
    
    // 阻止右键菜单
    window.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handleContextMenu = (event: MouseEvent): void => {
    const ctx = this.renderSystem?.getRenderContext();
    if (ctx instanceof Canvas2DRenderContext && event.target === ctx.canvas) event.preventDefault();
  };

  onDestroy(): void {
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('touchstart', this.handleTouchStart);
    window.removeEventListener('touchmove', this.handleTouchMove);
    window.removeEventListener('touchend', this.handleTouchEnd);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.set(e.code, true);
    Engine.instance.eventSystem.emit('input:keydown', { key: e.code, event: e });
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.set(e.code, false);
    Engine.instance.eventSystem.emit('input:keyup', { key: e.code, event: e });
  };

  private handleMouseDown = (e: MouseEvent): void => {
    this.mouseButtons.set(e.button, true);
    this.mousePosition = new Vector2(e.clientX, e.clientY);
    
    Engine.instance.eventSystem.emit('input:mousedown', { 
      button: e.button, 
      position: this.mousePosition,
      worldPosition: this.getWorldMousePosition(),
      event: e 
    });
    
    // 检测点击的游戏对象
    this.checkMouseInteraction('down');
  };

  private handleMouseUp = (e: MouseEvent): void => {
    this.mousePosition.set(e.clientX, e.clientY);
    this.mouseButtons.set(e.button, false);
    
    Engine.instance.eventSystem.emit('input:mouseup', { 
      button: e.button, 
      position: this.mousePosition,
      worldPosition: this.getWorldMousePosition(),
      event: e 
    });
    
    this.checkMouseInteraction('up');
  };

  private handleMouseMove = (e: MouseEvent): void => {
    this.mousePosition = new Vector2(e.clientX, e.clientY);
    
    Engine.instance.eventSystem.emit('input:mousemove', { 
      position: this.mousePosition,
      worldPosition: this.getWorldMousePosition(),
      event: e 
    });
  };

  private handleTouchStart = (e: TouchEvent): void => {
    this.preventCanvasScroll(e);
    
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      this.touches.set(touch.identifier, touch);
    }
    
    Engine.instance.eventSystem.emit('input:touchstart', { 
      touches: Array.from(this.touches.values()),
      event: e 
    });
    
    this.checkTouchInteraction('start');
  };

  private handleTouchMove = (e: TouchEvent): void => {
    this.preventCanvasScroll(e);
    
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      this.touches.set(touch.identifier, touch);
    }
    
    Engine.instance.eventSystem.emit('input:touchmove', { 
      touches: Array.from(this.touches.values()),
      event: e 
    });
  };

  private handleTouchEnd = (e: TouchEvent): void => {
    this.preventCanvasScroll(e);
    
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      this.touches.delete(touch.identifier);
    }
    
    Engine.instance.eventSystem.emit('input:touchend', { 
      touches: Array.from(this.touches.values()),
      event: e 
    });
    
    this.checkTouchInteraction('end');
  };

  private preventCanvasScroll(e: TouchEvent): void {
    const ctx = this.renderSystem?.getRenderContext();
    if (e.cancelable && ctx instanceof Canvas2DRenderContext && e.target === ctx.canvas) e.preventDefault();
  }

  private getWorldMousePosition(): Vector2 {
    const renderer = this.renderSystem;
    if (!renderer) return this.mousePosition;
    let { x, y } = this.mousePosition;
    const ctx = renderer.getRenderContext();
    if (ctx instanceof Canvas2DRenderContext) {
      const rect = ctx.canvas.getBoundingClientRect();
      if (rect.width && rect.height) {
        x = (x - rect.left) * ctx.width / rect.width;
        y = (y - rect.top) * ctx.height / rect.height;
      }
    }
    const worldPos = renderer.screenToWorld(x, y);
    
    return new Vector2(worldPos.x, worldPos.y);
  }

  private checkMouseInteraction(type: 'down' | 'up'): void {
    const worldPos = this.getWorldMousePosition();
    const scripts = Engine.instance.getActiveComponentsByType('Script') as Script[];
    for (const script of scripts) {
      if (Vector2.distance(script.gameObject.transform.worldPosition, worldPos) >= 50) continue;
      if (type === 'down') script.onMouseDown?.();
      else script.onMouseUp?.();
    }
  }

  private checkTouchInteraction(type: 'start' | 'end'): void {
    const touches = Array.from(this.touches.values());
    const scripts = Engine.instance.getActiveComponentsByType('Script') as Script[];
    for (const script of scripts) {
      if (type === 'start') script.onTouchStart?.(touches);
      else script.onTouchEnd?.(touches);
    }
  }

  // 公共API
  isKeyPressed(key: string): boolean {
    return this.keys.get(key) || false;
  }

  isMouseButtonPressed(button: number): boolean {
    return this.mouseButtons.get(button) || false;
  }

  getMousePosition(): Vector2 {
    return this.mousePosition.clone();
  }

  getMouseWorldPosition(): Vector2 {
    return this.getWorldMousePosition();
  }

  getTouches(): Touch[] {
    return Array.from(this.touches.values());
  }

  update(deltaTime: number, components: Component[]): void {
    // Input系统主要处理事件，不需要常规更新
  }
}
