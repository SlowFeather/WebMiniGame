# WebMiniGame 场景协议 v1

在 `/editor.html` 的浏览器控制台运行下例。右上角的 AI 命令台一次接收一个 JSON 对象，包含 `op`。AI 客户端先取 `capabilities`，将 `data.schema` 作为输入的 JSON Schema，按返回的 `commands` 和 `prefabs` 选择命令。接口不需要模型密钥；宿主可以把同一函数接到自己的工具调用层。

```js
const call = async command => {
  const result = await window.GameAI.execute(command);
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.data;
};
const api = await call({ op: 'capabilities' });
console.log(api.commands, api.schema);
await call({ op: 'batch', commands: [
  { op: 'object.create', object: {
    id: 'crate', kind: 'box', position: [-1, 4, 1], scale: [0.7, 0.7, 0.7],
    material: { shading: 'npr', color: '#24ca9b' },
    body: { type: 'dynamic', shape: 'box', mass: 2, friction: 0.7, ccd: true }
  } },
  { op: 'object.update', id: 'orb', patch: { lod: { distances: [18, 30], hysteresis: 0.1 } } }
] });
await call({ op: 'editor.select', id: 'crate' });
await call({ op: 'editor.viewport', options: { tool: 'translate', snap: true } });
await call({ op: 'physics.apply', id: 'crate', mode: 'impulse', value: [1, 2, 0] });
await call({ op: 'simulation.step', frames: 120 });
console.log(await call({ op: 'object.inspect', id: 'crate' }));
console.log(await call({ op: 'physics.status' }));
await call({ op: 'simulation.reset' });
const scene = await call({ op: 'scene.export' });
await call({ op: 'scene.validate', scene });
await call({ op: 'history.undo' });
```

在自己的 TypeScript 入口中使用，无需编辑器 DOM：

```ts
import { createGame3D } from './engine/3d';
import { SceneRuntime, type Command, type SceneFile } from './engine/3d/scene';

async function boot(canvas: HTMLCanvasElement, scene: SceneFile) {
  const { engine, view } = await createGame3D({ canvas });
  const runtime = await SceneRuntime.create(view, scene);
  engine.start();
  await runtime.execute({ op: 'simulation.play' });
  return (command: Command) => runtime.execute(command);
}
```

示例庭院依赖 `src/example/garden.ts` 中的 `prefabs`，作为 `SceneRuntime.create(view, gardenScene, prefabs)` 第三个参数传入。自定义预制件工厂每次返回独立 `ModelAsset`；卸载即释放几何、材质、贴图和骨架。每个 `Engine` 同时注册一个场景运行时，切换场景用 `scene.import`，退出用 `engine.clear()`。Rapier WASM 通过独立 `rapier.js` 加载，部署时保留该文件。原始 2D 和灯塔入口无需引入场景运行时。

## 命令速查

| 操作 | 字段及语义 |
| --- | --- |
| `capabilities` | 版本、单位、命令、可批量编辑的 `edits`、完整 JSON Schema、预制件、视口是否连接；`renderer` 返回请求后端（`auto/webgpu/webgl2`）、实际后端、是否回退及 WebGPU/WebGL2 状态，`features` 返回物理、骨骼动画、LOD、分块、NPR/PBR 和休眠渲染能力，`limits` 返回对象、分块和批处理上限 |
| `scene.export` / `scene.validate` / `scene.import` | 导出编辑文档；校验和导入传 `scene`。校验检查结构和引用，导入时加载模型。导出不保存模拟进度 |
| `scene.rename` / `scene.settings` | `name`；`settings` 含 `background`、`gravity`、`fps` 和 `quality: auto/eco/high` |
| `object.list` / `object.inspect` | 获取已挂载 ID；按 `id` 查询 `spec`、实时局部变换、LOD、物理状态、动画片段和骨骼 |
| `object.create` / `object.update` / `object.delete` | `object`；`id,patch`；`id` 递归删除。修改 `parent` 可重挂，`null` 回到根。材质按字段合并，`body/lod/animation` 整项覆盖或设 `null` |
| `camera.set` / `camera.inspect` | `camera: {position,target,fov}`，FOV 为度；查询返回当前视角和文档相机。编辑器的环绕、聚焦和自适应取景属于预览 |
| `editor.select` / `editor.viewport` | `id` 或 `null`；`options` 支持 `tool: select/translate/rotate/scale`、`grid`、`snap`、`frame: selection/home`，空对象查询状态 |
| `batch` / `history.undo` / `history.redo` | `commands` 为 1 至 256 条编辑命令，先验证最终层级，再准备模型，整个批次只产生一次撤销记录；最多保留 50 次编辑 |
| `simulation.play` / `simulation.pause` / `simulation.step` / `simulation.reset` | 播放、暂停、推进 `frames` 个固定步（默认 1，上限 600）、从文档重置。模拟中修改文档前先重置 |
| `physics.apply` | `id,mode,value`；动态体 `impulse` 冲量、`velocity` 线速度、`force` 替换持续力（传零清除），运动学体 `move` 下一步世界坐标 |
| `physics.raycast` / `physics.status` | `origin,direction,distance` 返回最近的 `{id,distance,point}` 或 `null`；状态包含步数、重力、最近 64 条接触记录 |
| `animation.play` / `animation.pause` / `animation.resume` | `id`；播放另传 `clip` 名称或索引、可选 `repeat,speed,fade`。持久化默认动作使用 `object.update` 的 `animation` 字段 |
| `animation.seek` / `animation.pose` | `id,seconds`；`id,bone,rotation`，骨骼名或序号，暂停后设置局部 XYZ 欧拉角，属于运行时姿势 |
| `chunk.set` / `chunk.delete` / `chunk.list` / `chunk.retry` | 传 `chunk` 新增或替换、按 `id` 删除、列表查询加载状态、按 `id` 重新加载 |
| `engine.stats` / `engine.render` | 后端、画质、休眠、帧和系统统计；立即绘制一次，不推进模拟 |

返回 `Promise<{ok:true,data} | {ok:false,error:{code,message}}>`。`invalid` 表示参数格式不符合协议，`conflict` 表示操作条件或范围错误，`runtime` 包含资源或引用错误。按队列执行，调用者应检查 `ok`。默认单位为米、秒、弧度，Y 轴向上，颜色为 `#rrggbb`。新对象种类为 `group/box/sphere/capsule/cylinder/cone/light/model/prefab`。灯光 `light` 使用 `type: sun/sky/point`、颜色 `color`、强度 `intensity`，日光可附加 `shadow:true`。模型用 `source`，预制件用 `prefab`。

## 模拟与流式场景

刚体仅挂根对象，可在其下添加视觉子节点。`body.type` 为 `fixed/dynamic/kinematic`，`shape` 为 `box/sphere/capsule/cylinder`。`size` 为完整尺寸，默认取对象缩放，碰撞体位于节点原点，球取最小轴直径。模型使用显式碰撞尺寸。`sensor:true` 只触发事件，`ccd:true` 适合高速物体。每步 1/60 秒，每帧最多累计 0.1 秒。通过 `engine.eventSystem.on('physics3d:contact', fn)` 订阅进入和离开，或在脚本实现 `onCollisionEnter/Exit`、`onTriggerEnter/Exit`。运动停止且没有活动脚本时调度器可休眠。

`lod.distances` 是由近到远的切换距离（不含零）；回程按 `hysteresis` 降低阈值，默认 12%。曲面基本体自动减少分段，盒体保持原形；模型和预制件远景使用包围体代理。自制精细层级可直接调用 `createLOD([{distance:0,object:near},{distance:30,object:far}])`，用 `Node3D.add` 挂载。LOD 切换减少绘制，释放资源使用分块。

```json
{"op":"chunk.set","chunk":{"id":"hill","center":[20,0,0],"radius":32,"margin":6,"objects":[
  {"id":"trunk","kind":"cylinder","position":[20,1,0],"scale":[0.5,2,0.5],"lod":{"distances":[15,25]}}
]}}
```

`center` 只用于距离判定，分块内对象位置按世界或父级坐标填写。也可将 `objects` 换成 `source:"/chunks/hill.json"`，文件内容是对象数组，模型路径相对页面。分块内父级只能引用同块对象。相机进入 `radius` 时按距离排序，默认最多并发 3 个分块，离开 `radius + margin` 卸载。状态 `cold/loading/ready/failed`；异步结果在卸载后到达会释放。已加载对象用 `hill/trunk` 查询，永久修改使用 `chunk.set`。模型和分块应来自受信任的同源静态资源。

验证：`npm test`、`npm run typecheck`、`npm run build`。在 Playwright CLI 打开初始庭院，分别以 `eval` 运行 `tests/editor-flow.js`（模拟、LOD、分块、撤销）与 `tests/pixels3d.js`（像素和休眠），兼容路径为 `/editor.html?backend=webgl2`。
