Status: resolved
Resolved: 2026-10-30
Type: task
Blocked by: 05（已 resolved）；顺序边 11, 14
AFK

# 实装：动画钩子

## Question

按 05 号票 `## Answer` 的 API 定稿实装动画钩子：

1. 两个入口：`applyExternal*` 的 `{animate}` 糖（入场）与 `controller.animate(plan)`（飞行）；`CanvasView` 的 `animation` prop 与 `animationDriver` 驱动缝。
2. 新增/退场识别（吸收后 id 差集）与单条 Promise 语义；已定影的 superseded / aborted / disposed / cameraInterrupted 收口。
3. 镜头缓动复用内核 `viewportFocus` / `entryCameraViewport` / `tweenViewport`（anchor 落点 + 绝对缩放 + cam 空间插值，非 `centerViewportOn` 直调）；与滚轮/拖拽/导航打断的优先级。
4. `prefers-reduced-motion` 与默认关闭语义（存量零变化）。
5. 文档 + 测试：计划生成/状态机 jsdom 钉死；真手感归 06 原型，不在本票重复。
6. `npm run check` 全绿；`dist` 本票不重建。

边界：动画不得写入 `node.data` / 快照 / `semanticHash`；kernel 只出纯几何计划，DOM 过渡住渲染层。

## Notes（2026-10-30，21 号票扩展）

21 号票把动画核心扩成「频道 + 统一 run」：`AnimationChannel = 'graph' | 'lift' | 'tier'`，每频道至多一个 run、频道间并行；`AnimationResult.reason` 增 `'noop'`；`AnimationConfig` 升 v2，新增 `lift` 组（`shape` / `duration` / `easing` / `exitDuration` / `fromScale`）。12 实装 run 核心 + 入场/镜头两效果；抬升效果与细节卡归 22。细节见 21 Answer §4 与 §7。

## Answer

2026-10-30 实装完成（`npm run check` 全绿 **1037/1037**；`dist` 未重建——归发版票统一）。基线 `9549ec0`，`feat/observation-window` 已并入。

**公共 API（15/17/20/22 消费面）**
- kernel（`flowloom/kernel` / 根出口）：`src/kernel/animation-config.ts`（配置类型、`ANIMATION_CONFIG_VERSION=2`、`ANIMATION_DEFAULTS`、`resolveAnimationConfig`）与 `src/kernel/animation.ts`（`AnimationChannel`/`AnimationResult`/`AnimationResultReason`/`AnimationRun`/`LiftRunRequest`/`CameraTargetInput`/`AnimationTimeline`/`compileEntryTimeline`/`ANIM_EASING`/`entryCameraViewport`/`viewportFocus`/`tweenViewport`/`entryOffsetVector`/`partialEdgePoints` + `export * from animation-config`）。
- controller：`applyExternal(changes, options?)` / `applyExternalGraph(graph, options?)` / `applyGraph(graph, options?)` 重载（无 options 保持 void）；`animate(plan: FlyPlan, opts?: { signal? }) → Promise<AnimationResult>`；`readonly viewportLimits`；`animationDriver: AnimationDriver | undefined`。
- 类型面（`flowloom/svelte` barrel 导出，`src/svelte/animation-types.ts`；`controller-types.ts` re-export）：`FlyTarget` / `FlyPlan` / `EntryRunOptions` / `AnimatedApplyOptions` / `EntryTargets` / `AnimationDriver`。
- `CanvasView` prop `animation?: AnimationConfig`（`canvas-props.ts`）。
- 驱动内部面（`RendererAnimationDriver`，`src/svelte/animation-driver.ts`；宿主一般不用）：`nodeTransitionParams(id)`、`pinnedNodeIds()`（**票 15 剔除 pin 缝**：当前 graph run 的新增∪退场 id）、`runOf(channel)`（**票 22 判在途**）。`lift(request): AnimationRun` 为占位——恒 resolve `{completed:false, reason:'noop'}`，22 替换实现；`abort(reason, channel?)` 无频道=全部。
- 配置形状（22 直接消费）：`ResolvedAnimationConfig = { version:2, mode, entryDelay, edge{...}, node{...}, camera{...}, lift{shape,duration,easing,exitDuration,fromScale} }`；`LiftRunRequest = { nodeId, from:Rect, to:Rect, viewSize:Size, config:ResolvedLiftAnimationConfig }`。

**文件新增**：kernel `animation.ts` / `animation-config.ts`；svelte `animation-types.ts` / `animation-gate.ts`（重载门面 + 差集 + signal 收口）/ `animation-plan.ts`（计划/次序/目标/终点）/ `animation-driver.ts`（频道 run + rAF 编排）/ `animation-edge.ts`（端点/dash/箭头）/ `animation-camera.ts`（接管检测）/ `animation-props.ts`（节点过渡）/ `animation-view.ts`（挂载缝）。改动：`CanvasView.svelte` / `CanvasNodes.svelte`（唯一 `transition:` + 参数读取）/ `canvas-props.ts` / `controller.ts`（extends 门面）/ `controller-types.ts`（外置类型）/ `index.ts`（svelte barrel）/ `kernel/index.ts` / docs / CHANGELOG / GLOSSARY。

**语义与裁定（与 05/21 字面的差异与澄清）**
- **过渡 direction**：Svelte 的 `transition:`（双向）传给过渡函数的 direction 恒为 `'both'`，无法在同一份配置里表达不同 in/out 时长；故过渡函数返回 Svelte 源生的**延迟配置函数**（源码 `is_function(options)` 分支按真实腿以 `'in' | 'out'` 调用），进场吃 `node.duration`、退场吃 `node.exitDuration`。指令仍只有一条 `transition:`、无 `|global`。
- **入场 Promise 终点**：取**存在的轨道**的 max（有边才算 edgeEnd、有新增节点才算 nodeEnd、镜头轨在立且未被接管才算 camEnd）。纯退场批因此立刻 `instant`（Q4「Promise 立刻 resolve」），镜头缺位时也不为单轨等 `camera.duration`；`AnimationTimeline.total` 仍按 05 §4 公式（完整节奏值，纯函数测试钉死）。
- **纯退场批的 exitDuration**：不存在视觉轨道 → run instant，但 out 腿仍要有时长；驱动保留一个 `removalWindow`（ids + exitDuration，按 exitDuration + 50ms 后弃）供 params thunk 读取，避免把后续本地删除误套旧批时长。
- **镜头接管**：首帧写入前先比对「武装时视口」——延迟窗口内用户动过镜头也算接管（不抢回）；之后每帧比对上一写入值。接管后不等镜头轨。
- **关档的飞行**：`mode:'none'` / 减动 / `duration ≤ 0` 时先把视口落到目标再 resolve `instant`（导航不失效）。
- **超时/顶替**：supersede/abort 时边轨写回整条 `d`（终态；不留半截前缀），镜头停在最后写入值（新 run 从当前值继续）；节点过渡由 Svelte 自行收尾。
- **辖域提示**：入场目标取根容器差集（外部门辖域=根容器）；用户身处子图容器时，不在当前视图的 id 不产生 DOM 过渡、镜头目标按根坐标计算——22 的 lift 不受影响。
- 保留型节点/机器边、本地编辑、`node.data`/快照/`semanticHash` 零写入均按 05 §3/§9 钉死；`readOnly` 与动画正交（照常可播）。

**测试（+71 面，1037/1037）**
- kernel 26（`animation.test.ts` 10：`resolveAnimationConfig` 缺省逐字段/坏枚举/clamp/exitDuration 跟随/version1+lift/NaN；`compileEntryTimeline` n=1 精确/camDelay 三档/stagger/overlap 两端；`animation-geometry.test.ts` 16：`tweenViewport` 端点与 cam 空间 0.5/单调、`entryCameraViewport` anchor/scale/pan/limits/ifNeeded/零容器、`viewportFocus` 点/矩形、`entryOffsetVector` 无/单/多入边、`partialEdgePoints` 四型/端点/单调）。
- controller 14（重载两形、差集含 rect、removed、保留型/机器边剔除、数据更新空目标、无驱动、signal 前置/在途、整图门与别名、animate、viewportLimits/animationDriver、本地编辑不播）。
- 驱动 7（窗口次序/时长/退场、offset 向量、pin 名单、配置按 run 缓存、mode none、system+matchMedia、频道 supersede/abort/lift noop）。
- 过渡参数 5（in/out、offset 关键帧、延迟夹 0、duration 0、零参数）；边前缀/箭头 6。
- jsdom 13（`CanvasViewAnimation.test.ts`：不传 prop 与缺省配置 DOM 逐字一致、本地编辑零 run、mode none 零 WAAPI、全零时长同步增删、supersede/aborted/disposed、退场不 await、镜头接管/到点、边端点档逐帧前缀+收尾复原、dash 档属性揭示+撤净、edgeJump 退化 dash）。
