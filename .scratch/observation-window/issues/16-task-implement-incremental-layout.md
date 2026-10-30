Status: resolved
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

2026-10-30 实装完成，按 10 号票 §1–§6 全量落地（`npm run check` 全绿 865/865，`dist` 未重建——归发版票 18）。

**公共 API（后续票 11/17/20/22 消费面）**
- `ExternalNodeChange.below?: string`（`src/kernel/external.ts`）：落位阶梯第 2 档。`external-place.ts` 的 `belowSpot`：`x = 宿主 x ?? 锚左缘`、`y = 锚底 + AUTO_LAYOUT_GAP_Y`（自 `layout.ts` import，值 80），锚高走 `nodeRect`（`nodeSize` 派生）。允许重叠、无占用扫描；缺锚降档不抛错；批内顺序天然成立（upsert 顺序循环）。
- 守卫（`external-guard.ts`）：白名单加 `below`（`assertId` 强制非空字符串）；新增 `near`×`below`、`y`×`below` 两条互斥（三要素消息）；既有单边 x/y 静默忽略零变；`width`/`height` 留给票 11。
- `stackNodes(source, graph, ids, options?)` + `interface StackNodesOptions { top?; left? }`（`src/kernel/layout.ts`，384 行未撞红线，经 `./layout` 由 kernel barrel 导出）：名单序即列序；首节点 `(left ?? 首.x, top ?? 首.y)`；其后 x 同点、`y += nodeSize(前驱).height + AUTO_LAYOUT_GAP_Y`；走 `applyMoves`（`moveNodesTo` + 组框重适配）、不清 reroute；死 id 跳过、重复去重保首见、全在目标位/空名单同引用。
- `LayoutCommands.stack(ids, options?)`（`layout-actions.ts`，走既有 `commit`：no-op 同引用、零快照、boolean）+ `controller.stackNodes(ids, options?)`（`controller-types.ts` 声明、`controller.ts` 透传）。未注册内建命令 id，无只读拦截（程序化恒放行；只读归票 14）。

**实施随腿**
- `controller.ts` 原 399/400：把私有 `exportHost()` 抽为 `export-actions.ts` 的 `exportHostOf(source)`（`wiringHostOf` 同款先例；行为零变），腾出行数后加 `stackNodes`；现 394 行。
- `autoLayout` 一字未改；`below` 不自动连边；`below` 不进节点身/undo/semanticHash。

**测试（+22 面，865/865）**
- `external-place.test.ts` +6：below 精确落点/宿主 x 覆写/折叠与 widget 行尺寸（含票 11 content 扩展点标记）/同锚重叠/批内 below-of-below/缺锚降档。
- `external-teachability.test.ts` +3：near×below、y×below 互斥消息、below 非空字符串 + x+below 放行。
- `layout-stack.test.ts` 新文件 9 面：名单序 vs 图数组序、x 恒定、y 递进（widget/折叠高）、`{top,left}`、死 id、重复 id、no-op 同引用、名单外与 reroute 零变化、组框随动。
- `controller-layout.test.ts` +3：stack 恰一张快照/选区不动/不清 reroute、原地锚与 `{top,left}` 两档、no-op 零订阅。
- `controller-stream.test.ts` 新文件 1 面：1000 节点 / 100 批 × 10 混合高度（plain 48 / widget 76 / 端口行 64）经 `applyExternal` 流式追加——逐批既有坐标零变化、reroute 零清空、快照栈零增长（恰一张用户快照，undo 一次到底且外部节点存活），并逐步核 below 链精确 y。

**文档**：`docs/usage.md`/`usage.en.md` 排布节新增「增量布局」（两原语样例 + 两条边界：列 x/列宽宿主自管 G1、gap v1 不可覆写）、外摄阶梯改四级并补 `below`、API 参考表补 `stackNodes`；`CHANGELOG.md` 顶部 `## 未发布` 记公共 API（票 18 收口发版）。
