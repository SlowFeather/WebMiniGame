import { Component } from '../core/Component';
import { Engine } from '../core/Engine';
import type { RenderSystem } from '../system/RenderSystem';

export abstract class UIElement extends Component {
  static readonly componentTypeName: string = 'UIElement';
  public width: number = 100;
  public height: number = 50;
  public anchor: { x: number, y: number } = { x: 0.5, y: 0.5 };
  public pivot: { x: number, y: number } = { x: 0.5, y: 0.5 };
  public interactive: boolean = true;
  
  protected domElement: HTMLElement | null = null;
  private lastTransform = '';

  onInit(): void {
    this.createDOMElement();
  }

  onDestroy(): void {
    if (this.domElement && this.domElement.parentNode) {
      this.domElement.parentNode.removeChild(this.domElement);
    }
  }

  protected abstract createDOMElement(): void;
  
  protected updateDOMTransform(): void {
    if (!this.domElement) return;
    
    const transform = this.gameObject.transform;
    const renderer = Engine.instance.getSystem<RenderSystem>('Render') ??
      Engine.instance.getSystem<RenderSystem>('RenderSystem');
    const point = renderer?.worldToScreen(transform.position.x, transform.position.y) ?? transform.position;
    const x = point.x - this.width * this.pivot.x;
    const y = point.y - this.height * this.pivot.y;
    
    const value = `translate(${x}px, ${y}px) rotate(${transform.rotation}deg) scale(${transform.scale.x}, ${transform.scale.y})`;
    if (this.lastTransform === value) return;
    this.lastTransform = value;
    this.domElement.style.width = `${this.width}px`;
    this.domElement.style.height = `${this.height}px`;
    this.domElement.style.transform = value;
  }
}
