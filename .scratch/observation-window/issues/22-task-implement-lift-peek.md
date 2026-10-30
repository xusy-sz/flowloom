Status: resolved
Type: task
Resolved: 2026-10-30
Blocked by: 21（已 resolved）；顺序边 11, 12, 13, 14, 20
AFK

# 实装：抬升查看浮层

## Question

按 21 号票 `## Answer` 实装抬升查看浮层（21 已定：库内卫星模态对话框、content 档专属、B 真 FLIP）：

1. 库内卫星模态对话框：背板 + 细节卡（`role=dialog` / `aria-modal` / `aria-labelledby` / 焦点陷阱 / 焦点归还画布根）；卡片标题条 32 + 内容区，按内容区比例装 `maxSize`（缺省 560×420，margin 24），视口居中。
2. 触发：只读内建双击/Enter（`onNodeDoubleClick` 钩子优先）；可编辑只走 `controller.lift(id)`；只对 content 档；单击/Tab/框选/多选不开卡。
3. 与 19/20 的档位收口：底层保持当前档、抬升节点豁免「选中回全量」、`LodOptions.selectionFull`（缺省 true；观察窗 false）。
4. 内容组件第二次挂载（`NodeContentProps` 加 `lod:'full'` / `readOnly`，按 `liftedId` 键控、卸旧挂新）、07 focus/dim 不落卡片、08 只读、09 剔除不 pin/不计挂载数。
5. 动画走 05 v2 的 `lift` 独立频道：`flip` 缺省、640ms、spring（`ANIM_EASING.spring`）、退场 160ms 不 await；`lift()` 返回开场 run 的 `Promise<AnimationResult>`（无 reject；`noop`/`aborted`/`superseded`/`disposed`/`instant`）。
6. 收起契约（21 §5）：Esc / 点背板 / 用户视口手势关并吞手势；数据与程序化视口变化不关；无钉住；节点删除/切容器瞬时收场；焦点归还。
7. 测试：几何/起点/配置纯函数；jsdom 触发矩阵、dialog 焦点、收起、低配、只读、剔除、换节点键控、开/关往返无泄漏、`data-fl-lift*` 与 id 唯一；文档新节；`npm run check` 全绿；`dist` 本票不重建。
8. `playground/` 演示：原型 `lift-proto.*` 保留为调参台种子；17 验收页按 21 定稿接线。

12 提供频道/run 核心与 v2 配置解析；14 提供只读姿态；20 提供 `selectionFull` 与抬升豁免——三条边已补。


## Answer（2026-10-30）

按 21 §0–§10 实装，全部验收面落地：

- **API**：`CanvasView.lift?: boolean | LiftOptions`（`maxSize` 560×420 含标题条、`margin` 24；坏值回落/负值 clamp）；controller 侧车 `lift(nodeId) → Promise<AnimationResult>` / `closeLift()` / `getLiftedId()`（`lift-slot.ts`：不进图/undo/快照/序列化/semanticHash/getState/toUiFormat/剪贴板、不被 `applyExternal` 冲掉；开/关/切换/失效各恰一次通知；无效 lift `noop` 零通知；关一开始 `getLiftedId` 即 undefined）。
- **触发**：只读 + lift 开档时 content 档双击/Enter 内建开卡（`onNodeDoubleClick` 返回 true 优先）；default 档/子图占位/可编辑画布沿旧行为；单击/Tab/框选/多选/程序化选中不开；触发与 API 都不改选区。
- **几何/动画**：`lift-geometry.ts` 纯函数（装框四例钉子、视口/margin 夹取、0×0 fail-open、三形起点与出视口夹取）；`animation-driver` 的 `lift` 频道占位换真效果（flip/grow/center、640 spring、退场 160 不 await、关档/减动 instant、Promise 永不 reject）；`animation-run.ts`（ChannelRun/FrameClock）与 `motion-gate.ts` 为守行数抽出。
- **渲染**：`lift-view.svelte.ts`（自订阅 controller+viewSize、卡片模型、退场窗口、选中变化关、焦点归还）+ `LiftOverlay.svelte`（背板+细节卡、dialog 三角、焦点陷阱、七事件隔离、`data-fl-lift*` 钩）；卡片住 `.fl-canvas` 内 `.fl-world` 外，视口居中；内容组件第二次挂载（`lod:'full'`/`readOnly`、按 `liftedId` 键控）；tokens 补 `--fl-lift-*`（浅深两套，z 层同值）。
- **接缝**：19/20 LOD 底层保持当前档 + 抬升节点豁免选中回全量（`selectionFull` 缺省 true）；07 focus/dim 不落卡片；09 剔除不 pin/不计挂载数；导出/序列化/undo 不含卡片；视图卸载 `disposed` 侧车保留。
- **测试/门禁**：新测 62 面 1167/1167（纯函数 17、controller 12、驱动 5、jsdom 28）；`npm run check` 全绿；`npm run play:build` 通过；`dist` 不重建（仅 `dist/tokens.css` 原样同步——`dist-shape` 逐字节测试）。
- **文档**：`docs/usage.md` + `usage.en.md` 新「抬升查看（细节卡）/ Lift peek」节 + TOC + API 参考；`CHANGELOG.md` 本条。
- **交接 17**：props `lift`、API 三方法、`LiftOptions`/`LiftProp` 导出、`data-fl-lift*` 钩、`animation.lift` v2 配置、`lod.selectionFull:false` 组合、宿主景深 CSS 配方均已定稿。

### 复核修订（2026-10-30，review fixes）

退场淡出改为从当前视觉起（含开场中途）：驱动 `aborted` 保留末帧，卡片/背板在退场窗口开始时捕获 inline opacity、保留 transform、设 inline transition 并于下一帧归零（CSS 类不再设 `opacity:0`；`exitMs===0` 仍即时卸载）。卡片 DOM id 改用独立随机前缀 `fl-lift-*`（不再与节点 id 前缀共享命名空间，节点 id 恰为 `lift` 也不撞）；`data-fl-lift-head`/`data-fl-lift-content` 已补进公共钩文档。
