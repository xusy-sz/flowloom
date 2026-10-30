Status: resolved
Type: task
Blocked by: 07（已 resolved）
AFK

# 实装：focus / dim

## Question

按 07 号票 `## Answer` 的 API 定稿实装聚焦与调暗：

1. 聚焦状态旁挂槽（零快照、零 `node.data` 写）；`CanvasView` 画布级 prop 单入口 `focus?: FocusSet | null`（07 定稿：不做 controller 方法入口，选择态与聚焦互不接管）。
2. 结构钩：成员 `data-fl-focus`、点名调暗 `data-fl-dim`、画布根 `data-fl-focus-active`；**无** `--fl-*` 变量（07 Q6）；库内零预置视觉（宿主 CSS 单源）；逐元素查表、不校验 id、不特判空集；属性名公共契约。
3. 宿主给集；无遍历助手（07 Q4 不出，未来形态=单跳邻接原语也不在本票）；selected 与 focus 独立通道可叠加。
4. 镜头跟随零新 API（07 Q3）：无自动飞、无糖方法、无跟随模式——文档写组合范式（设 prop + `controller.animate({to:{kind:'ids',…}})`，怼脸/整线取景宿主自选）。
5. 文档 + 测试（07 §7 验收面）：存量零变化、换引用更新、无效 id 静默、空集、dim 袋独立、只读可用、selected+focus 叠加、剔除不 pin、导出中性、多实例各自 prop。
6. `npm run check` 全绿；`dist` 本票不重建。

## Answer（2026-10-30）

按 07 号票 `## Answer` 落地，`npm run check` 全绿（92 文件 / 853 测试；code_limits 0 违规），`dist` 未重建。

**实现面**

- 新增 `src/svelte/focus-props.ts`：`FocusSet`（07 §2 原签名）+ 逐元素查表纯函数 `focusMark`/`focusActive`——零 kernel 依赖、零内建视觉、零 `--fl-*` 变量；`FocusSet` 从 `src/svelte/index.ts` type-only 导出（`NodeState` 同款位置）。
- `CanvasView` 新 prop `focus?: FocusSet | null`：画布根 `data-fl-focus-active`（非 null/undefined 即亮，空集也亮）；节点根 `data-fl-focus`/`data-fl-dim`；边轨道 path 与箭头 path 同标（07「箭头随边」实装归本票）；`CanvasNodes`/`CanvasLinks` 透传。逐元素自查，不校验 id、不特判空集、换对象引用更新。
- 无 controller 面（无 `setFocus`/双入口/自动飞/`focusNode` 糖/跟随模式/遍历助手）；selected 独立通道可叠加；不 pin 剔除 id；导出中性。
- 文档：`docs/usage.md` 新「聚焦与调暗」节（API 表/呈现契约/宿主 CSS 补集与点名两档/镜头组合目标范式——注明 `controller.animate` 归 12 号票、当前未提供/边界清单）+ `docs/usage.en.md` 镜像；API 参考 `CanvasView props` 表增 `focus`。
- 测试：新增 `src/svelte/CanvasViewFocus.test.ts`（10 例：不传/null 基线逐字、成员落点、空集、换引用 diff、无效 id、dim 独立、selected+focus 叠加、导出中性、多实例各自 prop、零快照/undo/semanticHash）+ `fixtures/FocusProps.svelte.ts`（$state 代理 props 活图夹具）。

**偏差/待接缝**

- 07 §7「只读照常可用」待 14 号票落地后才有可测面——本票纯呈现零写路径，文档已记边界。
- 凸出 `CanvasView.svelte` 400 行红线：仅压缩 7 处空行（无注释/行为改动）腾出 prop 航线位；`CanvasViewFocus` 逻辑全部住在 `focus-props.ts` 与两个内部件。
