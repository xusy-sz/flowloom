Status: resolved
Type: task
Blocked by: 08（已 resolved 2026-10-30）；顺序边 11, 13
Resolved: 2026-10-30
AFK

# 实装：只读姿态

## Question

按 08 号票 `## Answer` 的入口矩阵实装只读：

1. `readOnly` 旁挂槽（`CanvasView` prop + `controller.setReadOnly`），零快照、零图状态污染。
2. 派发环与命令面逐入口拦截：拖节点、拖线/改连、reroute、双击改名、搜索/拖放落位、Delete/粘贴/成组/转字图/折叠、undo/redo；宿主注册命令的处置按定稿。
3. 保留面回归：点选、框选、缩放、平移、右键菜单、键盘导航/aria、订阅通知。
4. 程序化写入（`applyExternal` / `applyGraph` / `addNode` / `setNodeData`）照常——观察窗直播依赖此条。
5. 文档 + 测试：逐入口 jsdom 钉「无变更/无快照/无通知」；只读下选择/缩放/平移照常。
6. `npm run check` 全绿；`dist` 本票不重建。

## Answer

按 08 定稿实装完成；`npm run check` 全绿（966/966，code_limits 0 违规；`dist` 未重建）。

### 公共面（加性 minor）

- `controller.setReadOnly(readOnly: boolean): void` / `controller.isReadOnly(): boolean`——旁挂真源（`src/svelte/read-only-slot.ts`）：不进 node.data/undo/semanticHash/UI 格式/导出、恒不落快照、不被 `applyExternal` 冲掉、不持久化；`!!` 布尔化；翻转恰一次 `subscribe` 通知、同值不通知（翻转收场合并进同一次）。
- `CanvasView` prop `readOnly?: boolean`（`canvas-props.ts` / `src/svelte/read-only-view.svelte.ts`）：undefined=不表态不碰槽、true/false=挂载与变更写槽、卸载或回 undefined 复位 false（与手调 `setReadOnly` 不混用，已文档化）。
- 画布根 `data-fl-read-only="true"`（仅 true 时出现；零内建 CSS/`--fl-*`、无 `aria-readonly`）。
- 供件加性 `readOnly?: boolean`：`WidgetComponentProps`（自定义 widget，`onCommit` 库侧兜底 no-op）、`NodeContentProps`（内容组件）；`WidgetControl` 五内建型 `disabled`（值可见、节点高不变）。
- 宿主独立挂载件自订阅：`PropertiesPanel` 控件 disabled、`SelectionToolbox` 整条隐藏。

### 交互机（kernel 纯函数参数）

- `SelectionWorld.readOnly` / `LinkWorld.readOnly`（加性可选字段）与 `RerouteMachineResult.consumed`（加性可选）：选择机按压照常选中（含端口点外半圈）但手势落 idle、pointer-move 零图写、Delete 忽略、框选/Escape 照旧；连线机端口按压 no-op 落选区机；reroute 机边路径/中继点按压吞掉（不插点/不拖点/不清选区）并由派发环阻断下传。
- 派发环 `settleReadOnly()`：拖动/reroute 按松手收尾（恰一张快照、新插点保留）、连线中止（零写入零快照）、框选取消、右键菜单静默关闭；通知归 controller 合并一次。

### 命令面与程序化边界

- `CommandActions.executeCommand` 按 id 拦 `fl:undo`/`fl:redo`/`fl:paste`/`fl:delete-selection`/`fl:group-toggle`/`fl:convert-subgraph`/`fl:auto-layout`/nudge×8，返回 false（`setRunner` 覆写亦拦）；其余命令与宿主注册命令照跑。
- 程序化写面（`applyExternal*`/`applyGraph`/`addNode`/`setNodeData`/`undo`/`paste`/排布/子图/`setNodeLocks`/视口/导航…）零门禁；`nodeLocks` 与只读两套独立旁挂（无优先级/耦合）。

### 测试面

新测 5 文件 44 面 966/966：`controller-readonly.test.ts`（18：API/旁挂纪律/逐入口拦/翻转收场/视口域）、`controller-readonly-commands.test.ts`（5：命令拦/保留命令/程序化/nodeLocks）、`kernel/readonly.test.ts`（7：三机世界纯函数面）、`CanvasViewReadOnly.test.ts`（9：DOM/供应件/双击拖放/子图与复制）、`CanvasViewReadOnlyFlip.test.ts`（5：翻转收场/保留面/prop 语义）。夹具：`fixtures/readonly-{controller,canvas}.ts` + `ReadOnlyProps.svelte.ts`；静态审计随件更新（`tokens.test`/`CanvasViewBoxModel.test` 扫面加 `NodeHeader.svelte`）。文档：`docs/usage.md` + `usage.en.md` 新增「只读姿态」节与 API 表四项 + CHANGELOG 未发布条。
