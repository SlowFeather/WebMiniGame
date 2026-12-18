import {
  BackSide, CanvasTexture, EquirectangularReflectionMapping, Mesh, MeshBasicMaterial,
  RepeatWrapping, SphereGeometry, SRGBColorSpace
} from 'three/webgpu';
import type { RenderSystem3D, Shading } from '../engine/3d';

export function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function skyTexture(view: RenderSystem3D, sunset: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 260, 0, 570);
  const colors = sunset
    ? ['#253758', '#756783', '#e59279', '#ffe392', '#76555b']
    : ['#2560ca', '#49ade7', '#94e2f6', '#e0fcf4', '#72bed3'];
  [0, 0.45, 0.68, 0.81, 1].forEach((y, i) => sky.addColorStop(y, colors[i]));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const random = randomStream(283);
  for (let i = 0; i < 47; i++) {
    const x = random() * 2048;
    const y = 414 + random() * 94;
    const size = 5 + random() * 16;
    const lobes = Array.from({ length: 16 }, (_, index) => {
      const dx = index / 8 - 1;
      const r = (0.22 + random() * 0.75) * (1 - Math.abs(dx) * 0.7) * size;
      return { x: x + dx * size * 2.7, y: y - r * 0.7, r };
    });
    ctx.globalAlpha = 0.38 + random() * 0.58;
    for (const offset of [0, 2048, -2048]) {
      if (x + offset < -100 || x + offset > 2148) continue;
      ctx.save();
      ctx.translate(offset, 0);
      ctx.fillStyle = sunset ? '#c88683' : '#c0effa';
      ctx.beginPath();
      ctx.ellipse(x, y, size * 3.4, size * 0.23, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const puff of lobes) {
        ctx.fillStyle = sunset ? '#ffcc9c' : '#ffffff';
        ctx.beginPath();
        ctx.ellipse(puff.x, puff.y, puff.r * 1.23, puff.r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = sunset ? '#d3867b' : '#cfedf8';
        ctx.beginPath();
        ctx.ellipse(puff.x - 2, puff.y + puff.r * 0.35, puff.r * 1.15, puff.r * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  if (sunset) {
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(1776, 487, 8, 1776, 487, 90);
    glow.addColorStop(0, '#fff9ce');
    glow.addColorStop(0.08, '#ffda88ca');
    glow.addColorStop(1, '#ffac6400');
    ctx.fillStyle = glow;
    ctx.fillRect(1686, 397, 180, 180);
  }
  const texture = view.own(new CanvasTexture(canvas));
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  return texture;
}

export function createSky(view: RenderSystem3D) {
  const day = skyTexture(view, false);
  const evening = skyTexture(view, true);
  const environment = view.own(evening.clone());
  environment.mapping = EquirectangularReflectionMapping;
  const material = view.own(new MeshBasicMaterial({
    side: BackSide, fog: false, toneMapped: false, depthWrite: false, map: day
  }));
  const sky = new Mesh(view.own(new SphereGeometry(250, 48, 28)), material);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  view.scene.add(sky);
  return (style: Shading) => {
    material.map = style === 'npr' ? day : evening;
    view.scene.environment = style === 'npr' ? null : environment;
    view.scene.environmentIntensity = 0.85;
  };
}
