import { Engine } from '../core/Engine';
import { ScriptSystem } from '../system/ScriptSystem';
import { RenderSystem3D, ViewOptions } from './RenderSystem3D';

export { Node3D } from './Node3D';
export { createSurface } from './Surface';
export type { SurfaceOptions, Shading } from './Surface';
export { RenderSystem3D } from './RenderSystem3D';
export type { Backend, ViewOptions } from './RenderSystem3D';
export type { Quality } from './Resolution';

export async function createGame3D(options: ViewOptions) {
  const engine = Engine.instance;
  const view = await RenderSystem3D.create(options);
  if (!engine.getSystem('Script')) engine.registerSystem('Script', new ScriptSystem());
  engine.registerSystem('Render3D', view);
  return { engine, view };
}
