Status: open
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
