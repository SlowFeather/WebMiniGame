import { ComponentSystem } from '../core/ComponentSystem';
import { Animator } from '../components/Animator';
import { ParticleSystem } from '../components/ParticleSystem';

export class AnimationSystem extends ComponentSystem<Animator | ParticleSystem> {
  getComponentTypes(): string[] {
    return ['Animator', 'ParticleSystem'];
  }

  accepts(component: Animator | ParticleSystem): boolean {
    return component instanceof Animator ? component.playing :
      component.emissionRate > 0 || component.getParticles().length > 0;
  }

  getPriority(): number {
    return 25;
  }

  update(deltaTime: number, components: (Animator | ParticleSystem)[]): void {
    for (const component of components) component.update(deltaTime);
  }
}
