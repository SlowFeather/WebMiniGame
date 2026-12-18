import { ComponentSystem } from '../core/ComponentSystem';
import { Component } from '../core/Component';
import { AudioSource } from '../components/AudioSource';
import { Engine } from '../core/Engine';
import { Vector2 } from '../core/Vector2';

export class AudioSystem extends ComponentSystem {
  needsNextFrame(): boolean { return false; }
  getComponentTypes(): string[] {
    return ['AudioSource'];
  }
  private unsubscribe: Array<() => void> = [];
  private masterVolume: number = 1.0;
  private listenerPosition: Vector2 = Vector2.zero;

  onInit(): void {
    const engine = Engine.instance;
    this.unsubscribe.push(
      engine.eventSystem.on('audio:setMasterVolume', (volume: number) => this.setMasterVolume(volume)),
      engine.eventSystem.on('audio:setListenerPosition', (position: Vector2) => {
        this.listenerPosition = position;
        engine.requestFrame();
      })
    );
  }

  onDestroy(): void {
    for (const fn of this.unsubscribe) fn();
    this.unsubscribe.length = 0;
  }

  update(deltaTime: number, components: Component[]): void {
    const audioSources = components.filter(c => c.enabled) as AudioSource[];
    
    for (const source of audioSources) {
      // 3D音频处理
      if (source.spatial) {
        const transform = source.gameObject.transform;
        const distance = Vector2.distance(transform.position, this.listenerPosition);
        
        // 简单的距离衰减
        const attenuation = 1 - Math.min(1, Math.max(0, 
          (distance - source.minDistance) / (source.maxDistance - source.minDistance)
        ));
        
        // 应用音量
        const audio = source['audio'];
        if (audio) {
          audio.volume = source.volume * attenuation * this.masterVolume;
        }
      }
    }
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    Engine.instance.requestFrame();
    Engine.instance.eventSystem.emit('audio:masterVolumeChanged', this.masterVolume);
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }
}
