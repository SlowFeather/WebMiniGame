# WebMiniGame

面向浏览器 2D 游戏的 TypeScript 框架。用 `GameObject` 组织场景，用 `Component` 保存状态，用 `Script` 编写行为。Canvas 2D 默认保留上一帧，只重画变化影响的区域。示例是一个带全量重绘对照的星环轨道场景，不是 Unity 编辑器或 Unity 项目运行时。

## 本地运行

```sh
npm ci
npm start
npm run typecheck
npm test
npm run build
```

开发服务器地址见 `npm start` 的终端输出。生产构建在 `dist/`，可直接打开 `dist/index.html`，也可以将整个目录部署到静态服务器。图标随示例打包，场景纹理由本地代码生成。引擎入口是 `src/engine/index.ts`，示例入口是 `src/index.ts`。

## 最小示例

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
