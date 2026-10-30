Status: resolved
Type: task
Blocked by: 09（已 resolved）；顺序边 11, 12, 13, 14
AFK
Resolved: 2026-10-30

# 实装：视口剔除

## Question

按 09 号票 `## Answer` 的剔除口径实装（裁定记录见 09 §0）：

1. 纯函数 `visibleGraphRect` / `rectsIntersect` / `visibleNodes` / `visibleGroups` /
   `visibleEdges`——kernel 面零 DOM（09 §2）。
2. `PortWorld.nodeIndex?` 可选索引 + `portAnchor` 索引命中；`link-render` 粗筛先行
   （先算包围盒、候选边才算锚点与路径串），跨线桥只吃可见边（09 裁定 B）。
3. `CanvasView` `cull?: boolean | CullOptions`（缺省关；`overscanPx` 缺省 200 屏幕 px）——
   接线外置 `cull.svelte.ts`（CanvasView 399 行贴红线）+ viewSize 镜像（Minimap 先例）。
4. 渲染层：`CanvasNodes` 迭代可见节点、`CanvasLinks` 过滤边/端口点/中继点、组框过滤；
   钉住集**只为正确性钉**（读屏锚点 / 编辑中 / 连线与 reroute 手势 / 动画 run / 宿主
   `pinnedIds`），**选区和聚焦不钉**（09 §4）。
5. 挂载计数属性 `data-fl-mounted-node-count` / `data-fl-mounted-edge-count`；
   `data-fl-node-count` 语义不变（仍是图总数）。
6. 与 12 号动画的冲突收口：**不建 knownIds 账本**；run 的 id pin，非 run 的卸载/重挂恒 0ms
   （09 §5.2）。
7. 文档 + 测试 + `playground/cull.html` 压力页（4k–6k 假数据、剔除开关、圈大小滑杆、
   四个读数——09 §7）。
8. `npm run check` 全绿；`dist` 本票不重建。低配档不在本票（20 号）。

## Answer（2026-10-30 实装完成）

按 09 §0 裁定逐条落地；`npm run check` 全绿（typecheck 0 error / lint / prettier / 1081 tests / code_limits 0 违规）。dist 未重建（发版票统一）。

### 落地面

1. **kernel `src/kernel/cull.ts`（新，纯 TS 零 DOM）**：`EDGE_CULL_PAD_PX=20`、`visibleGraphRect`（size≤0 或 scale≤0 → undefined）、`rectsIntersect`（闭区间，贴边算相交）、`visibleNodes`（`nodeSize` 矩形 ∩ rect，pinned 恒收入，输入序子序列）、`visibleGroups`（组框 ∩ rect）、`visibleEdges`（`bbox(两端节点矩形 ∪ reroute 点)` 外扩 `padPx/scale` ∩ rect；粗筛先于 waypoints/路径串；pinned 恒收入；悬边无可度量几何时保守挂载）。`PortWorld.nodeIndex?` 可选 id→节点索引；`portAnchor` 索引命中 O(1)、未传/未命中回退线性 find。barrel 全导出。
2. **link-render**：每趟建 `nodeIndex` 并放入 `PortWorld`；`extras.cull?: EdgeCullOptions & { rect: Bounds }`——候选边先粗筛（再摘改连隐藏边）、只对候选边算 waypoints/路径串、`outputTypeIdIndex` 只展开候选边源节点、跨线桥 `detectEdgeJumps` 只吃可见集；端口点按「节点矩形 ∩ rect」过滤（与 `visibleNodes` 同口径；pinned 离屏节点的 dot 不渲染——本来也不可见），中继点跟边可见性。路径串装配抽到 `link-path.ts`（link-render 317 行；原 376 行 + 剔除接线会破 400）。
3. **渲染接线**：`CanvasView` prop `cull?: boolean | CullOptions`（`canvas-props.ts`；`overscanPx` 缺省 200 屏幕 px、clamp [0,2000]，`pinnedIds` 同匹配节点/边）；`cull.svelte.ts` 持 `$derived`（无 rAF 循环）输出 nodes/groups/edgeCull；`CanvasView` 新增 `viewSize` 镜像（`controller.viewSize` 槽订阅即现值校正）；`CanvasNodes` 新 prop `nodes` 迭代、`CanvasLinks` 新 prop `cull` 过滤；组框用 `visibleGroups`；画布根 `data-fl-mounted-node-count`、`.fl-edges` svg `data-fl-mounted-edge-count`（`data-fl-node-count`/`-edge-count` 语义不变）。`CanvasView` 395→391 行：指针四处理器外置 `canvas-pointer.ts`。
4. **钉住集（只为正确性）**：`aria-activedescendant` 锚点、标题编辑目标、连线手势起点、reroute 拖拽边、动画 run 的新增/退场节点与边（驱动读取面新增 `pinnedEdgeIds()`，`EntryState` 记 edges/removedEdges）、宿主 `pinnedIds`。选区/focus/nodeLocks/readOnly 不钉。**不建 knownIds 账本**——剔除卸载/重挂恒 0ms（票 12 run 门覆盖）。
5. **fail-open**：`viewSize` 未发布或 0×0 → 全量挂载；尺寸发布后收窄。剔除与只读/focus/dim/locks/nodeStates/导出正交。
6. **文档/演示**：`docs/usage.md` + `usage.en.md` 新「视口剔除」节 + TOC + API props 行 + 演示清单；`playground/cull.html` + `cull-demo.js`/`cull-demo-app.svelte`/`cull-demo-state.svelte.js`（5600 节点+约 7300 边、剔除开关、保留圈滑杆、缩放钮、节点/边挂载数与帧耗时读数），挂 `hub.html`；`CHANGELOG.md` 未发布段。

### 测试面（09 §7 逐条）

- 纯函数 18 面（`src/kernel/cull.test.ts`）：闭区间贴边/四向 overscan 扩张/负坐标/scale 0.1 与 4/0×0 → undefined/折叠与 content 与未注册/空图/pinned；边横穿视口、reroute 在圈内、整条圈外、pad 贴边 1px、padPx 按 scale 折图单位、悬边、空集；组相交与圈外。
- 渲染模型 7 面（`link-render-cull.test.ts`）：粗筛先于锚点/路径/类型解析（离屏节点测宽即炸的几何探针）、横穿长边、pinned 边、改连隐藏、reroute dot、端口点、缺省全量零变化、桥只吃可见集。
- 驱动 1 面：`pinnedEdgeIds()` 新增+退场、run 结束空集。
- jsdom 16 面（`CanvasViewCull.test.ts`）：5000 节点 1280×800/scale1/overscan200 → 挂载数 ≪5000 且 === `visibleNodes`、图总数属性不变、平移往返回基线；边挂载数；cull 不传=全量；fail-open；组框；宿主 pinnedIds；a11y 锚点、标题编辑、连线手势、reroute 手势；动画五接缝（cull 卸载零 outro/重进零 intro/可见删除恰一次 outro/已剔除删除零 outro/首屏零 intro + run 的节点与边 pin）；静态零 `getBoundingClientRect`/`IntersectionObserver`；5000 节点纯筛选 p95 ≤ 2ms。
- 计数：**1081/1081**（114 文件）。

### 偏离 / 记录

- `link-render` 端口点过滤用「节点矩形 ∩ 剔除矩形」而非直接拿 `visibleNodes` 结果（两者同口径；link-render 不持有 pinned 节点集，pinned 离屏节点的端口点不渲染——本来不可见）。`CanvasLinks` 的 `cull` prop 类型仍为 `EdgeCullOptions & { rect: Bounds }`（未加字段）。
- 动画 run 结束后的 pin 解除发生在下一次输入重算（平移/缩放/图变即触发；无独立计时器——09 的「run 结束解除」在可观察面上成立，静态驻留仅多挂到下一次重算）。
- `flNodeTransition` 两腿皆 0ms 时改为直接返回同步 `{duration:0}`（原延迟配置函数分支把 animate 排进 microtask；剔除首帧收窄会在同一 each 块撞上 Svelte outrogroups 空窗——实装中实测崩溃后修正；非零腿行为不变）。新增一条断言。
- `outputTypeIdIndex` 只展开候选边源节点（cull 关时也从「全节点」收窄到「边源节点」——输出逐字不变，纯省工）。
- 未做：空间索引、LOD/低配档（归 19/20）、`display:none` 档、IO、调试可视化、per-node 策略、子图特殊化（09 §9 原样划出）。

### 给 20 号票（缩放档低配）的公共面

- 视口数学：`visibleGraphRect(viewport, size, overscanPx)`、`rectsIntersect`、`visibleNodes`、`visibleGroups`、`visibleEdges`（`EdgeCullOptions`）、`EDGE_CULL_PAD_PX`（`flowloom/kernel`）。
- prop 面：`CanvasView cull?: boolean | CullOptions`；`CullOptions { overscanPx?, pinnedIds? }`（`flowloom/svelte` 类型导出）。
- 挂载读数：`.fl-canvas[data-fl-mounted-node-count]`、`.fl-edges[data-fl-mounted-edge-count]`；图总数属性不变。
- 内部读取面：`cull.svelte.ts` 的 `createCullView(deps)` 输出 `{ nodes, groups, edgeCull }`（20 号可在同一派生面加缩放档决策）；`PortWorld.nodeIndex` 与 `portAnchor` 索引路；驱动 `pinnedNodeIds()`/`pinnedEdgeIds()`。

### 复核修订（2026-10-30，review fixes）

动画 run 的 pin 解除不再依赖下一次输入重算：驱动新增 run 变更订阅（run 起/落各通知一次），CanvasView 镜像为 `$state` 代次并接入 `createCullView` 的 `runEpoch()` 派生依赖——run settle 当拍即重算释放 pin（替代上方「偏离 / 记录」中的旧口径）。
