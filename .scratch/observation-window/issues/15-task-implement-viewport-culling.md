Status: open
Type: task
Blocked by: 09（已 resolved）；顺序边 11, 12, 13, 14
AFK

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
