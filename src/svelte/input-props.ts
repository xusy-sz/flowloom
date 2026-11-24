/** CanvasView 输入配置面类型（票 02 落地，spec §4.1）：`input` 是唯一新增的输入
 * 配置顶层 prop——与呈现旁挂面（focus/animation/cull…）同款：不持久化、不进图数据/
 * undo/序列化/semanticHash，多画布各自解析。
 * 分层心智（spec §4.1）：姿态 `readOnly` 与输入映射 `input` 分属两层，不混装；
 * 键位仍归 `controller.commands`（bind/unbind/match/bindings + condition）。
 * 本票只落 `keyboard.tabTraversal`；`pointer` 档由票 04 加性扩展。 */

/** 键盘输入配置。 */
export interface CanvasInputKeyboard {
  /** Tab 遍历开关；缺省 true。false=Tab/Shift+Tab 不消费、原生穿过画布（画布内
   * 折叠钮/widget 输入框等成为正常 tab stop）。on 时逐字回到图序遍历。 */
  tabTraversal?: boolean;
}

/** `CanvasView` 顶层 `input` prop 形状。整体或子对象省略=不表态（不碰 controller
 * 槽）；部分指定只覆盖指定项。 */
export interface CanvasInput {
  keyboard?: CanvasInputKeyboard;
}
