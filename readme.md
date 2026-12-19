# WebMiniGame

面向浏览器 2D 和 3D 游戏的 TypeScript 框架。用 `GameObject` 组织场景，用 `Component` 保存状态，用 `Script` 编写行为。2D 按脏区重画，3D 按需提交场景，二者共用调度器。没有持续更新任务时，引擎停止请求动画帧。

## 本地运行

```sh
npm ci
npm start
npm run typecheck
npm test
npm run build
```

开发服务器地址见 `npm start` 的终端输出。测试使用 Node.js 24。生产构建在 `dist/`，将整个目录部署到静态服务器，建议开启 gzip 或 Brotli。示例的模型和纹理由本地代码生成，无需访问素材站点。

| 页面 | 入口 | 内容 |
| --- | --- | --- |
| `/editor.html` | `src/editor.ts` | 3D 编辑器、AI 命令台、刚体模拟、动画和场景分块，附绯樱庭院示例 |
| `/coast.html` | `src/coast.ts` | 3D 潮汐灯塔，切换 NPR 日景、PBR 黄昏，拖动旋转、滚轮或双指缩放、自动环绕 |
| `/coast.html?backend=webgpu` | 同上 | 请求 WebGPU；不可用时由 Three.js 回退到 WebGL 2，并在能力接口中标记 `fallback` |
| `/coast.html?backend=webgl2` | 同上 | 强制 WebGL 2，方便比较兼容性 |
| `/index.html` | `src/index.ts` | 2D 星环轨道，局部重绘与全量重绘对照 |
| `/brickGame.html` | `src/brickGame.ts` | 2D 打砖块 |

## 场景编辑器和 AI

打开 `/editor.html`，在场景树或视口选择对象，工具栏切换平移、旋转、缩放和吸附。右侧编辑属性，点击空白或文件菜单的“场景设置”可修改重力、相机和画质。播放时观察弹球碰撞和风旗蒙皮；暂停后可单步，停止恢复编辑状态。场景文件菜单支持浏览器本地存档和 JSON 导入导出。窄屏通过顶栏打开层级和属性抽屉。模型路径指向同源部署的 glTF/GLB；JSON 只保存引用，不嵌入模型。

编辑器的 `window.GameAI.execute(command)`、右上角的 JSON 命令台和游戏里的 `SceneRuntime.execute(command)` 使用同一协议。[AI 开发指南和示例](docs/scene-ai.md) 包含调用顺序、参数、错误处理和边界。协议对外提供结构化工具调用，应用自己连接模型或代理。命令不执行任意 JavaScript。

## 3D 接入

3D 模块独立打包，纯 2D 入口不引入 Three.js。使用独立的 `<canvas id="world" style="display:block;width:100%;height:100dvh"></canvas>`，不要在同一个画布上预先创建 2D 或 WebGL 上下文。请通过 CSS 固定布局尺寸，绘图缓冲区由引擎根据设备像素比和画质控制。

```ts
import { BoxGeometry, DirectionalLight, HemisphereLight, Mesh } from 'three/webgpu';
import { GameObject } from './engine/core/GameObject';
import { createGame3D, createSurface, Node3D } from './engine/3d';

async function main() {
  const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
  const { engine, view } = await createGame3D({ canvas, quality: 'auto' });
  const sun = view.own(new DirectionalLight(0xffefcd, 2.4));
  sun.position.set(3, 5, 4);
  view.scene.add(sun, view.own(new HemisphereLight(0xffffff, 0x687797, 1.3)));
  const geometry = view.own(new BoxGeometry(2, 2, 2));
  const material = createSurface(view, 'pbr', {
    color: 0x20ba9d, metalness: 0.2, roughness: 0.42
  });
  const node = new GameObject('Player').addComponent(Node3D);
  node.add(new Mesh(geometry, material)).setRotation(0.3, 0.6, 0);
  canvas.onclick = () => node.setRotation(0.3, node.group.rotation.y + 0.25, 0);
  engine.start();
}
main().catch(console.error);
```

- `createGame3D` 异步初始化 `WebGPURenderer`，注册 `Script` 和 `Render3D` 系统。`backend: 'auto' | 'webgpu' | 'webgl2'` 可请求后端；默认优先 WebGPU，无法获取适配器或设备时尝试 WebGL 2。实际结果见 `view.backend`，请求与回退状态见 `view.capabilities()`。初始化失败时捕获 Promise 拒绝，运行中设备丢失可通过 `onError` 显示重试入口。示例允许返回 2D。
- `Node3D.group` 是 Three.js 的局部坐标组。每个对象建议挂一个 `Node3D`，通过 `GameObject.parent` 继承变换，`setActive(false)` 隐藏整个子树。3D 旋转用弧度，与 2D `Transform` 分开。`setPosition`、`setRotation`、`setScale` 和 `add` 自动请求绘制；直接改 Three.js 对象、灯光、材质或相机后应调用 `node.markDirty()` 或 `view.invalidate()`。修改投影参数还需 `view.camera.updateProjectionMatrix()`。
- `createSurface(view, 'npr', ...)` 使用共享分段明暗纹理，`'pbr'` 使用金属度、粗糙度和可选法线贴图。灯塔示例还使用了环境光照、色调映射、静态阴影缓存与实例化。3D 依赖视锥剔除，画面改变时重绘可见场景，不复用 2D 的像素矩形裁剪，以免深度、阴影和反射出错。
- `view.own(resource)` 登记几何体、贴图、材质、控件等共享资源，`engine.clear()` 时各释放一次。`createSurface` 自动登记材质，外部传入的贴图由调用方管理。销毁单个 `Node3D` 只移除节点，避免误释放共享数据。

### 导入模型

可选组件 `import { Model3D } from './engine/3d/Model3D'` 独立引入加载器。以下代码可放在 `main()` 内，替换方块构建逻辑：

```ts
const player = new GameObject('Player');
const model = player.addComponent(Model3D);
const asset = await model.load('/assets/player.glb');
if (asset.animations.length) model.play(0);
```

可加载 glTF 2.0 URL、GLB URL 或独立 GLB 的 `ArrayBuffer`。按名称或序号播放，`model.play('jump', false)` 单次播放并停留在最后一帧；播放时设置 `model.enabled = false` 暂停，设回 `true` 继续。替换模型或销毁组件会释放该模型独占的数据。需要压缩扩展时，可给 `load` 的第二个参数传入配置了解码器的 `GLTFLoader`。不要把加载器拥有的资源转交给其他仍存活的对象。

### 手机部署与测量

在 Android、iOS 和 PC 上用 HTTPS 部署同一份 `dist/`，本机开发可使用 localhost。手机直接访问开发机的局域网 HTTP 地址时，可能只能走 WebGL 2。实际后端取决于浏览器、硬件和图形加速设置。测试时记录后端、画质、实际分辨率、帧时间和持续运行后的温度，不能用桌面模拟视口替代真机测量。

`view.setQuality()` 可选 `auto`（最高 1.75 倍、240 万像素）、`eco`（最高 1 倍、90 万像素）和 `high`（最高 2 倍、400 万像素）。自适应档按 45 帧窗口调节分辨率。示例将节能档限制为 30 FPS，其他档为 60 FPS。游戏可单独调用 `engine.setTargetFPS(fps)`，它是上限而不是固定模拟步长。

`view.getRenderStats()` 返回实际后端、像素比、提交帧数、跳过帧数及最近一帧的绘制调用和三角形数。首次切换 PBR 可能包含环境贴图预处理。Three.js 固定在 r187：该版本的 `render()` 会启动内部帧循环，`RenderSystem3D` 在提交后停止该循环。更新版本后要重新验证静止帧请求。

在 Playwright CLI 打开 3D 示例、关闭自动环绕后，执行下列命令。检查读取画布像素、移动并复原相机，并在静止 500 毫秒内统计绘制和帧请求；请对两个后端及两种材质分别运行。

```powershell
npx --yes --package @playwright/cli playwright-cli --raw eval (Get-Content tests/pixels3d.js -Raw)
```

## 2D 接入

在自己的页面中创建 `<canvas id="gameCanvas" width="800" height="600"></canvas>`，从 TypeScript 入口使用：

```ts
import { createGame, createShape, ShapeType, RenderSystem } from './engine';

const engine = createGame({ canvasId: 'gameCanvas' });
const square = createShape('Player', {
  shape: ShapeType.Rectangle,
  position: { x: 100, y: 120 },
  size: { width: 42, height: 42 },
  color: '#24ca9b'
});
const view = engine.getSystem<RenderSystem>('RenderSystem')!;
const canvas = document.querySelector('canvas')!;
canvas.addEventListener('pointerdown', event => {
  const rect = canvas.getBoundingClientRect();
  const point = view.screenToWorld(
    (event.clientX - rect.left) * canvas.width / rect.width,
    (event.clientY - rect.top) * canvas.height / rect.height
  );
  square.transform.setPosition(point.x, point.y);
});
engine.start();
```

首次绘制后此例会休眠，点击画布时自动唤醒。`createGame` 注册默认系统，也可以像示例入口一样只注册所需的系统。默认坐标原点位于画布左上角，`setCamera(x, y, zoom)` 将指定世界坐标置于画布中心。要沿用以世界原点为中心的相机，调用 `view.setCamera(0, 0)`。如需自动调整分辨率，给画布加 `data-auto-resize="true"` 并为父容器设置独立尺寸。

## 更新与渲染

- `deltaTime` 单位为秒，最大为 `0.1`。`time.totalTime` 是累计模拟时间，不含休眠和后台暂停的时间。隐藏页面会取消帧请求。
- 活动脚本、运动中的 Transform、刚体、播放中的动画、粒子发射与存活粒子、`engine:update` 监听器会维持逻辑更新。没有画面变化时即使逻辑运行也不会绘制。纯统计面板可监听 `engine:afterFrame`，它不会让引擎保持唤醒。
- 自定义 `ComponentSystem` 默认有成员就持续更新。事件驱动系统可覆盖 `needsNextFrame()` 返回 `false`，收到外部事件后调用 `engine.requestFrame()`。系统收到的是缓存的组件快照，不要原地排序或修改该数组。
- 位置、旋转、缩放、层级、激活、显隐、图层、内置形状样式、纹理加载与移除等变化会触发失效。屏幕包围盒向外取整并留出抗锯齿边缘；只合并相交区域，远距离移动不清空中间地带。
- 渲染器按 128 像素网格索引，查询与脏区相交的可见对象，按 `layer`、`sortingOrder`、组件 ID 依次重画。先恢复被遮挡的底层，再叠加上层；一次联合裁剪中每个对象最多提交一次。
- 首帧、相机或画布变化、切换渲染目标、调用 `invalidate()` 时完整重绘。脏区覆盖至少 65% 或合并后超过 64 块时也回退到全量绘制。缺少 `clearRect`、`rect` 或 `clip` 的自定义上下文使用全量回退。
- `engine.forceRender()` 立即完整绘制一次，不推进物理、动画或脚本。`stop()` 暂停，`restart()` 重置时钟并发送 `engine:restart` 让游戏自行重置场景，`clear()` 释放对象、系统、资源和事件监听。

自定义渲染器继承 `Renderer`，实现 `getTypeName()` 和 `render(context)`。在 `save()` 与 `restore()` 之间调用 `this.transform.applyTo(context)` 后按局部坐标绘制。`getLocalBounds()` 应返回包含描边、阴影等效果的 `{ x, y, width, height }`，未知边界默认按整个视口处理。自定义绘制数据发生变化后调用 `markDirty()`。示例见 `src/example/orbitScene.ts`。

## 测量

在同一分辨率下切换「局部重绘」与「全量重绘」，「脏区边界」是独立 DOM 覆盖层。暂停后可以单帧前进。`getRenderStats()` 提供累计的 `frameCount`、`renderedFrames`、`skippedFrames`、`fullRedraws` 和本帧的 `dirtyRegions`、`redrawnPixels`、`drawnRenderers`。`getDirtyRegions()` 返回屏幕矩形。休眠时帧计数停止，`engine.getDebugInfo().sleeping` 为 `true`。

`npm test` 覆盖调度、边界、分层、粒子和资源生命周期。用 Playwright CLI 打开示例并在局部重绘模式下暂停后，可在 PowerShell 运行像素检查：

```powershell
npx --yes --package @playwright/cli playwright-cli --raw eval (Get-Content tests/pixels.js -Raw)
```

检查会等待 500 毫秒，随后重置场景并逐帧比较 10 次局部重绘与强制全量重绘。不同浏览器对抗锯齿的实现可能不同。面积是裁剪矩形覆盖的像素数，绘制对象数不是 GPU draw call，耗时是 JS 侧渲染系统的执行时间。它们不等于设备功耗或相对其他引擎的加速比。
