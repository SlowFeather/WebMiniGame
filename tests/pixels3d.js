async () => {
  const { instance, view, controls } = window.GameEngine;
  const source = view.renderer.domElement;
  const probe = document.createElement('canvas');
  probe.width = 96;
  probe.height = 96;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const capture = () => {
    // Read in the same task as the draw: WebGL does not preserve its default framebuffer.
    instance.forceRender();
    ctx.drawImage(source, 0, 0, probe.width, probe.height);
    return ctx.getImageData(0, 0, probe.width, probe.height).data;
  };
  const before = capture();
  const colors = new Set();
  for (let i = 0; i < before.length; i += 4) {
    colors.add(before[i] * 65536 + before[i + 1] * 256 + before[i + 2]);
  }
  const camera = view.camera;
  const previous = camera.position.clone();
  camera.position.x += 4;
  controls.update();
  await wait(160);
  const after = capture();
  let changed = 0;
  for (let i = 0; i < before.length; i += 4) {
    if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1])
      + Math.abs(before[i + 2] - after[i + 2]) > 20) changed++;
  }
  camera.position.copy(previous);
  controls.update();
  await wait(180);
  const frames = view.getRenderStats().renderedFrames;
  const request = window.requestAnimationFrame;
  let idleRequests = 0;
  try {
    window.requestAnimationFrame = callback => { idleRequests++; return request.call(window, callback); };
    await wait(500);
  } finally {
    window.requestAnimationFrame = request;
  }
  const stats = view.getRenderStats();
  const idleDraws = stats.renderedFrames - frames;
  const result = {
    backend: view.backend, size: [source.width, source.height],
    colors: colors.size, changed, idleRequests, idleDraws,
    sleeping: instance.getDebugInfo().sleeping, calls: stats.drawCalls
  };
  if (colors.size < 100 || changed < 150 || idleDraws || idleRequests || !result.sleeping || !stats.drawCalls) {
    throw new Error(JSON.stringify(result));
  }
  return result;
}
