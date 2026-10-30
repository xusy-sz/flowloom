Status: open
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
