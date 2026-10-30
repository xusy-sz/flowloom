Status: open
Type: task
Blocked by: 10（已 resolved）
AFK

# 实装：增量布局

## Question

按 10 号票 `## Answer` 落两个原语（**库不认列**，不加 `column` 概念、不加 `appendToColumn`）：

1. **`ExternalNodeChange.below?: string`**：`external-place.ts` 落位阶梯插入第 2 档——`x = 宿主 x ?? 锚左缘`、`y = 锚底 + AUTO_LAYOUT_GAP_Y`（从 `layout.ts` import，不新造常量）；吃 `nodeSize` 实际高；允许重叠、不做占用扫描；锚点缺位退回 `near`/默认档不抛错；批内顺序解析（后项可 `below` 前项）。
2. **形状守卫**（`external-guard.ts`）：`assertNodeChange` 白名单加 `below`（非空字符串）；新增两条互斥——`near`×`below`、`y`×`below`，报错按票 58 三要素（病因+合法选项+恢复动词）。**不动** `x`/`y` 单边坐标的既有行为。
3. **`stackNodes(source, graph, ids, options?)`**：名单序即列序（绝不按图数组序）；首节点落 `(left ?? 首.x, top ?? 首.y)`，其余 `y_i = y_{i-1} + nodeSize(前驱).height + AUTO_LAYOUT_GAP_Y`、x 全员同点；走 `moveNodesTo`（组框随动）、**不清 reroute**；死 id 跳过、重复 id 去重保首见、全在目标位同引用 no-op。落 `layout.ts`（现 336 行，若撞 400 行红线按票 13 先例拆 `stack.ts`）。
4. **命令面**：`LayoutCommands.stack(ids, options?)` 走既有 `commit` 收口（no-op 同引用、零快照、返回 boolean），`controller.stackNodes(ids, options?)` 透传 + `controller-types.ts` 声明。**不注册内建命令 id**，因此不加只读拦截（08 §程序化恒放行）。
5. **`autoLayout` 一字不改**（整图/选区初始摆位）。**不自动连边**：`below` 不带端口语义，边恒由宿主 `edges.upsert` 递。
6. **文档**：`docs/usage.md` + `docs/usage.en.md` 补 `below` 与 `stackNodes`（含「列 x 宿主自管、gap 不可覆写」两条边界）；`CHANGELOG.md` 记公共 API 变更（下游 vendor 可追踪）。
7. **测试**（按 10 号票 §6）：既有节点坐标零变化、reroute 零清空、快照零增（1000 节点 / 100 批 × 10 混合高度）；`below` 精确落点与混排尺寸；两条守卫互斥；批内顺序；`stackNodes` 十项（名单序、x 恒定、y 递进、`{top,left}` 锚、死 id、重复 id、no-op、名单外零变化、组框随动、只读放行）。
8. `npm run check` 全绿；`dist` 本票不重建。

## Answer

（待实装。）
