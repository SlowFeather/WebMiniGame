import {
  ColorRepresentation, DataTexture, MeshStandardMaterial, MeshToonMaterial,
  NearestFilter, RGBAFormat, Texture
} from 'three/webgpu';
import type { RenderSystem3D } from './RenderSystem3D';

export type Shading = 'npr' | 'pbr';
export interface SurfaceOptions {
  color?: ColorRepresentation;
  map?: Texture | null;
  vertexColors?: boolean;
  roughness?: number;
  metalness?: number;
  normalMap?: Texture | null;
  emissive?: ColorRepresentation;
  emissiveIntensity?: number;
}

const ramps = new WeakMap<RenderSystem3D, DataTexture>();

function gradient(view: RenderSystem3D): DataTexture {
  let ramp = ramps.get(view);
  if (!ramp) {
    const levels = [5, 5, 14, 14, 90, 155, 240, 255];
    const data = new Uint8Array(levels.length * 4);
    levels.forEach((value, index) => data.set([value, value, value, 255], index * 4));
    ramp = view.own(new DataTexture(data, levels.length, 1, RGBAFormat));
    ramp.minFilter = ramp.magFilter = NearestFilter;
    ramp.needsUpdate = true;
    ramps.set(view, ramp);
  }
  return ramp;
}

export function createSurface(view: RenderSystem3D, shading: Shading, options: SurfaceOptions = {}) {
  if (shading === 'pbr') return view.own(new MeshStandardMaterial(options));
  const { roughness, metalness, normalMap, ...base } = options;
  return view.own(new MeshToonMaterial({ ...base, gradientMap: gradient(view) }));
}
