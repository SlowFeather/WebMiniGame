// Run via Playwright CLI eval on the paused demo in dirty mode.
async () => {
  const { instance, renderer, scene } = window.GameEngine;
  const canvas = document.getElementById('gameCanvas');
  const { width, height } = canvas;
  const readback = document.createElement('canvas');
  readback.width = width;
  readback.height = height;
  const ctx = readback.getContext('2d', { willReadFrequently: true });
  ctx.globalCompositeOperation = 'copy';
  function read() {
    ctx.drawImage(canvas, 0, 0);
    return new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer);
  }

  if (scene.enabled || !instance.getDebugInfo().sleeping) throw new Error('Pause the scene before sampling');
  const start = renderer.getRenderStats().frameCount;
  await new Promise(resolve => setTimeout(resolve, 500));
  const idleFrames = renderer.getRenderStats().frameCount - start;
  const frames = 10;
  let changes = 0, outside = 0, different = 0, area = 0, drawn = 0;
  scene.reset();
  await new Promise(requestAnimationFrame);
  instance.forceRender();
  for (let i = 0; i < frames; i++) {
    const previous = read();
    scene.update(1 / 60);
    await new Promise(requestAnimationFrame);
    const current = read();
    const regions = renderer.getDirtyRegions();
    const stats = renderer.getRenderStats();
    area += stats.redrawnPixels;
    drawn += stats.drawnRenderers;
    instance.forceRender();
    const full = read();
    for (let j = 0; j < current.length; j++) {
      if (current[j] !== full[j]) different++;
      if (current[j] === previous[j]) continue;
      changes++;
      const x = j % width, y = Math.floor(j / width);
      if (!regions.some(b => b.x <= x && x < b.x + b.width && b.y <= y && y < b.y + b.height)) outside++;
    }
  }
  const result = {
    width, height, frames, idleFrames, changes, outside, different,
    meanPercent: 100 * area / (frames * width * height),
    meanDrawn: drawn / frames, fullDrawn: renderer.getRenderStats().drawnRenderers
  };
  if (idleFrames || !changes || outside || different || result.meanPercent >= 100) {
    throw new Error(JSON.stringify(result));
  }
  return result;
}
