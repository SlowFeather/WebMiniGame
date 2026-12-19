# 洄声：用 AI 编写、游玩和测试

工程使用 Node 24。`npm ci` 后运行 `npm run build`。`playwright-core` 使用本机匹配的 Chromium，可先执行 `npx playwright-core install chromium`，也可以将 `WMG_BROWSER` 设为本机已安装的 `chrome` 或 `msedge`。开发模式运行 `npm start`，在该服务下打开 `/life.html`。左上角齿轮可回到已解锁的节点、导入和导出本地 JSON 存档。正式游戏和测试驱动使用不同的存储键。

## 先发现协议

```sh
npm run -s ai -- editor --op capabilities
npm run -s ai -- life --op capabilities
npm run -s ai -- life --op cli.schema
npm run -s story -- --op schema
```

前两个命令分别查询 [场景协议](scene-ai.md) 和故事运行时，返回可用于模型工具调用的 JSON Schema；人生运行时的 `capabilities.story` 还列出章节、节点、分支、1D/2D/3D/4D 维度和所有玩法，`capabilities.features` 列出自动存档、全关卡选择、验收预览、跳关、递进元数据、计时遥测和相机环视。`cli.schema` 是浏览器驱动协议。`story` 是离线关卡编辑工具。浏览器中可直接 `await window.GameAI.execute({op:'game.observe'})`。每次调用返回 `{ok:true,data}` 或 `{ok:false,error:{code,message}}`。

`dimension` 表示当前小游戏的玩法空间，`storyDimension` 表示叙事视野从一维微光、二维回廊、三维生活到四维回响的主线进程。它们彼此独立：三维故事章节中，二维小游戏保留原有规则与平面操作板，叠在可环视的三维场景上；空间玩法则使用三维棋盘。AI 可从 `game.observe`、`game.levels`、`game.story` 和能力目录读取两个字段。维度提升时，`game.observe.dimensionShift` 返回 `{from,to,progress}`，可在自动验收中逐帧检查转场，也可用 `cli.capture` 保存手机和桌面画面。

## 开发循环

1. `npm run -s story -- --op list` 查看组装后的章节。`npm run -s story -- --op export` 的 `data` 是当前完整编辑文档，对应 `src/life/director.json`。
2. 在文档的 `edits` 中追加 `page.patch`、`page.insert`、`quest.insert`、`street.insert`、`page.branch` 或 `chapter.choice`。`quest.insert` 的各步由 `[稳定后缀,玩法,难度,标题,旁白]` 组成；`street.insert` 定义可自由选择顺序的房屋，每栋房内是一段独立连续任务，完成的信会进记忆册。`page.branch` 按之前章节选择替换原节点的玩法、标题和旁白；分支不能改变被记忆册引用的来源节点。节点 ID 以小写英文字母开头，全局唯一。`crossing` 的 `stops` 是按到访顺序排列的 `[地名,叙述]`。结构示例见 `tests/story-draft.json`。它是独立测试草稿，不能直接替代当前文档。
3. `npm run -s story -- --file draft.json` 验证候选文档，并自动通关、存档恢复所有章节选择组合；超过 256 条路线时用 `--max-routes` 显式提高上限。也支持 `--file -` 从标准输入读取整个 JSON。失败退出码非零。仅在确认完整文档后加 `--write`，通过检查后才替换项目内的编辑文档。
4. `npm run ai:walk` 输出每节使用的输入次数和模拟步数。可用 `npm run ai:walk -- --decisions-file tests/branch-route.json` 按章节指定混合分支；也支持 `--decisions` 直接传 JSON。还可单独验证 `npm run ai:walk -- --chapter yard --choice 1 --json`。自动玩家仅使用关卡观测和正常输入。无显示器的解谜每步可只花一个模拟 tick，统计不能当作真人游玩时长。
5. `npm run pace:plan` 输出基于玩法类型、难度和分支阅读时间的设计预期；它不是玩家实测。`game.pacing.expected` 和每节点 `expectedMs` 使用同一份规划，`activeMs` 仍只来自真人存档。
6. `npm test`、`npm run test:story`、`npm run typecheck`、`npm run build` 后跑 `npm run test:editor`、`npm run test:life`、`npm run test:asset`、`npm run test:orbit`、`npm run test:wheel`、`npm run test:lightline`、`npm run test:room-view`、`npm run test:world`、`npm run test:calendar`、`npm run test:street` 和 `npm run test:ending`。移动触控示例：`npm run -s ai -- life --size 390x844 --touch --webgl2 --file tests/cli-life.json`。

## 操作浏览器

`npm run -s ai -- life` 从标准输入按行接收 JSON，每行输出一次结果，同一进程共享一个浏览器会话。默认启动只监听本机的临时静态服务器，从 `dist` 加载游戏；也能用 `--url http://127.0.0.1:5173/` 连接已有服务。用 `--backend auto|webgpu|webgl2` 选择 3D 后端，旧参数 `--webgl2` 仍可用。`--file` 可传包含命令数组的 JSON，第一条失败即停止。省略 `--realtime` 时模拟时钟由驱动推进。

```jsonl
{"op":"test.start","id":"voice-witness"}
{"op":"game.observe"}
{"op":"cli.pixels"}
{"op":"game.step","frames":1,"input":{"action":true}}
{"op":"cli.assert","path":"stage.weather","value":1}
{"op":"cli.pixels"}
{"op":"cli.assert","path":"changed","compare":"gt","value":80}
{"op":"cli.idle"}
{"op":"cli.assert","path":"draws","value":0}
{"op":"cli.capture","name":"rain"}
{"op":"test.end"}
```

`game.observe` 包含地图、游戏状态、文本、设置、渲染统计；在 3D 关卡中，`stats.render.capabilities` 报告请求及实际渲染后端、WebGPU 检测/激活状态和回退状态，`stats.render.camera.yaw` 提供水平环视角度（弧度，范围 `[-π,π]`），可结合真实 `cli.swipe` 验证镜头变化且玩法状态未变。也可用 `game.camera` 直接设置验收视角，例如 `{"op":"game.camera","yaw":1.2}`；`game.observe.camera` 报告 `orbit`、`yaw` 和当前是否为俯视房间。`game.settings` 的 `flatRooms` 开关可在搬运关卡的 3D 斜视图与平面俯视图之间切换。房间的 `capabilities.story.roomTiles` 对 `>`,`v`,`<`,`^` 分别列出风向砖说明，`~` 为冰面，`O` 为折门，`=` 为升桥。`game.state` 只读动态状态。`game.pacing` 返回每章和每节点的本地实际游玩计时；自动测试会标明固定步进模拟时间，不会冒充玩家时长。方向 `x,y` 在 `[-1,1]`，向右、向下为正；`tap` 是行优先的格子编号、信封序号或超立方体顶点。`action` 和 `turn`（弧度）只生效一帧。`game.step` 的 `input:{}` 松开持续方向，省略则沿用上次方向。选择时调用 `game.choose`，`option` 为 0 或 1。`game.restart` 重试当前节；`game.skip` 按正常转场跳过当前关卡，验收时遇到分支自动选第一项，终章不可跳过。游戏设置菜单也提供同一操作。

雨钟关卡在 `game.observe.map.rhythm` 公布确定性曲谱：`beats` 中每拍包含 `period`、目标 `phase` 和 `pitch`，`tolerance` 是命中窗口。曲谱按节点种子生成并循环，首次点击只启动演奏；CLI 自动玩家按公开曲谱敲击。三维章节中，交互板内保留解谜手势，板外拖动调整水平环视。

`thread-4` 的 `unwind` 是回旋潮盘。通过 `page.patch`、`page.insert` 或 `test.start.override` 的 `wheel` 编排盘面，示例见 `src/life/director.json`。`sectors` 为每圈格数（8 至 16），每圈从正下方逆时针编号，内圈起算，格号为 `圈号 * sectors + 格序`。`gaps[r]` 列出第 r 圈中通往下一格的断口，`bridges[r]` 指向同格序的相邻外圈；两者都用圈内格序。`knots`、外圈 `exit` 用格号。初始格 0、星结和出口不得占桥头。无自定义布局时按难度生成。`game.observe.map.wheel` 还返回 `arcs`（能否前进）、`across`（桥对面格号或 -1）、`step`（每格弧度）。`stage.cell` 是当前格，`stage.lit` 按 `knots` 下标记录星结位掩码。用 `input.turn` 旋转，或 A/D 转一格；在桥上轻点或用 `action` 换轨。`npm run test:wheel` 验证真实触摸、键盘、休眠和自动通关。

开篇的 `tide-3` (`ribbon`) 沿变化的光轨滑行。编辑稿的 `ribbon` 定义每段 tick 数 `span` 和归一化弯点 `pins`；两者对应 `threadAt` 的平滑光轨。`game.observe.stage.x` 和 `aim` 是角色位置和指向，`caught` 是当前段贴线 tick，`stars` 是已点亮段数；`map.ribbon` 提供容错、满段阈值和总时长。用手指或鼠标横向指向轨迹，摇杆或 A/D 也能微调，`action` 暂时吸附轨道。

`tide-4` (`duet`) 让同一根输入线控制两粒光。编辑稿的 `duet.slots` 定义格数，`marks` 是按顺序抵达的 `[金光格,青月格,是否反向]` 三元组；第一束光当前走两格、第二束走一格，`action` 交换步幅；`game.observe.map.duet.marks[stage.beat]` 是下一个目标。左右点按或 `input.tap:0|1` 选择方向，`action`（空格）交换步幅；同向或反向的目标会分别按定义判定。两粒光只可在最后一个标记合流。编辑器会预先拒绝不可到达的目标组合。`npm run test:lightline` 验证移动端真实触屏输入、存档规则及待机场景。

在三维棋盘上，`game.observe` 的 `stats.render.projection.tiles` 提供 `{cell,x,y}`，坐标相对视口归一化，随镜头变化。`inFrame` 检查各格中心是否在视口内；`traveler`、`clocktower`、`memoryTree` 表示对应模型已经挂入当前场景。`{"op":"cli.waitFor","path":"stats.render.projection.clocktower","value":true}` 等待观测值（默认 5000 ms），不推进固定步进时钟。`{"op":"cli.tapCell","cell":101}` 点击当前投影位置，沿用 `--touch` 或鼠标，再用 `game.step` 推进一帧检查结果；不同于直接传入 `input.tap`，它会走实际屏幕拾取。

`game.levels` 默认返回全部关卡目录。每项包含章节、玩法、维度、难度、当前/已到达状态，以及 `progression.additions` 的本关新增内容。可按章节和之前的选择查询另一条路线，例如 `{"op":"game.levels","chapter":"campus","decisions":{"exam":1}}`。有分支的节点通过 `variant` 标明选择来源和选项。查询不更改当前路线；即使在预览中，`unlocked` 也只表示正式存档已到达的节点。

`game.story` 和 `game.pacing` 默认跟随当前路线，也接受 `decisions`，例如 `{"op":"game.story","decisions":{"exam":1}}`。分支会改变故事标题、旁白、玩法、难度与设计时长，`activeMs` 仍是原节点的实测时间，不按假设路线改写。

左上角设置的「全部关卡」中可切换章节、展开分支选项并进入任意节点。AI 使用 `game.level.select`，同样可以通过 `decisions` 指定此前章节的 0/1 分支。预览不写入正式存档，结束时调用 `game.level.exit`，即可恢复进入前的存档和路线。跳过最后一个可玩节点会进入结尾并保留实际盘面；结尾状态下的 `endingSkipped` 表示是否未解完最后一关。

在游戏设置中导出一份真人游玩存档后，可运行 `npm run -s pace:audit -- aftertide-save.json`，输出相对 22 小时目标的已测活跃时长、章节分布和有计时的节点数。`simulatedMsFromTicks` 单独列出游戏时钟，不能作为真人时长；`game.pacing.expected`/`npm run pace:plan` 是设计预期，也不能替代真人时长。活跃时间从游戏打开或继续后开始，只统计前台未暂停时间，因此静止解谜时的思考时间也会计入；切到后台、打开设置暂停或到达结尾时停止。活跃游玩每 30 秒自动存档。仍需真实玩家测试来校准 22 小时目标。

`test.start` 仍可用 `override` 覆盖除 ID 外的页面字段，`test.end` 恢复原进度；`game.level.select` 是不改规则数据的普通验收入口。只有驱动会话支持固定步进与 `test.start` 的测试覆盖。`save.list`、`save.load`、`save.export`、`save.import` 处理存档。`cli.export`、`cli.import` 按 `name` 操作 `output/playwright` 中的 JSON，编辑器对应场景，游戏对应存档。`cli.capture` 在同一目录输出 PNG。

`cli.play` 通过公开观测和普通输入运行自动玩家，选项为 `pages`、默认分支 `choice`、逐章节覆盖的 `decisions` 和 `limit`。它适用于关卡回归与快速全通关，不是玩家体验时间的测量。`game.letters` 返回已点亮街区的回信；`game.memories` 返回过往晴雨路线。`calendar` 观测公开各日活动、时间预算、每日限额和前置关系；`street` 观测公开所有房屋及已完成清单。

`cli.tap` 和 `cli.swipe` 使用视口比例坐标；`cli.key` 支持 `press/down/up`。`cli.pixels` 采样实际游戏画布，3D 采样会主动提交一帧；`changed` 与上次采样对比。`cli.idle` 仅查询状态，返回静止观察窗口内增加的绘制次数。`cli.assert` 检查上一条非断言命令的 `data`，连续断言可复用同一结果。
