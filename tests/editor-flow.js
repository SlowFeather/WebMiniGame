async () => {
  const call = async cmd => {
    const result = await window.GameAI.execute(cmd);
    if (!result.ok) throw new Error(`${cmd.op}: ${result.error.message}`);
    return result.data;
  };
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const verify = (pass, message) => { if (!pass) throw new Error(message); };
  const initial = await call({ op: 'scene.export' });
  const api = await call({ op: 'capabilities' });
  verify(api.viewport && api.schema && api.version === 1, 'Missing editor schema');
  const inspect = id => call({ op: 'object.inspect', id });
  await call({ op: 'editor.select', id: 'orb' });
  const viewport = await call({ op: 'editor.viewport', options: { tool: 'translate', snap: true } });
  verify(viewport.snap && viewport.tool === 'translate', 'Editor tools');
  await call({ op: 'editor.viewport', options: { tool: 'select', snap: false } });
  await call({ op: 'simulation.step', frames: 36 });
  const flag = await inspect('flag');
  verify(flag.animation.bones[1].rotation[0] !== 0 && (await inspect('orb')).position[1] < 1.4, 'Animation or gravity');
  const physics = await call({ op: 'physics.status' });
  verify(physics.events.length && physics.ticks === 36, 'No collision');
  await call({ op: 'simulation.reset' });
  await call({ op: 'batch', commands: [
    { op: 'object.create', object: { id: 'testbox', kind: 'box', position: [0, 2, 0] } },
    { op: 'object.update', id: 'testbox', patch: { material: { shading: 'npr', color: '#6cbded' } } },
    { op: 'camera.set', camera: { position: [0, 5, 62], target: [0, 0, 0] } }
  ] });
  await frame();
  await call({ op: 'engine.render' });
  verify((await inspect('orb')).lod === 2, 'Far LOD');
  verify((await call({ op: 'chunk.list' })).every(c => c.state === 'cold'), 'Chunk unload');
  await call({ op: 'history.undo' });
  await call({ op: 'editor.viewport', options: { frame: 'home' } });
  await frame();
  await frame();
  verify((await call({ op: 'chunk.list' })).every(c => c.state === 'ready'), 'Chunk reload');
  verify(JSON.stringify(await call({ op: 'scene.export' })) === JSON.stringify(initial), 'Unexpected authoring changes');
  return { commands: api.commands.length, collisions: physics.events.length, simulation: physics.ticks, restored: true };
}
