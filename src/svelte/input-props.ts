/** CanvasView 输入配置面类型（票 02 落地，spec §4.1）：`input` 是唯一新增的输入
 * 配置顶层 prop——与呈现旁挂面（focus/animation/cull…）同款：不持久化、不进图数据/
 * undo/序列化/semanticHash，多画布各自解析。
 * 分层心智（spec §4.1）：姿态 `readOnly` 与输入映射 `input` 分属两层，不混装；
 * 键位仍归 `controller.commands`（bind/unbind/match/bindings + condition）。
 * 本票落 `keyboard.tabTraversal` 与票 04 的 `pointer` 两档。 */

/** 键盘输入配置。 */
export interface CanvasInputKeyboard {
  /** Tab 遍历开关；缺省 true。false=Tab/Shift+Tab 不消费、原生穿过画布（画布内
   * 折叠钮/widget 输入框等成为正常 tab stop）。on 时逐字回到图序遍历。 */
  tabTraversal?: boolean;
}

/** 指针输入配置（票 04，spec §4.1）：只影响「左键从空白按下」的路由档；
 * 命中节点/端口/中继点/边/组时既有行为逐字不变。 */
export interface CanvasInputPointer {
  /** 空画布 plain 左键拖的缺省动作；缺省 'pan'。'box' 逐字回到 1.33.0 行为
   * （plain 拖=框选、Ctrl/Shift 追加、boxModifier 忽略）。 */
  emptyDrag?: 'pan' | 'box';
  /** emptyDrag='pan' 时的框选修饰键；缺省 'ctrl'。'box' 档忽略本项。
   * macOS 的 Ctrl+左键常被系统当右键——需框选时宿主设 'meta'。 */
  boxModifier?: 'ctrl' | 'meta' | 'alt';
}

/** `CanvasView` 顶层 `input` prop 形状。整体或子对象省略=不表态（不碰 controller
 * 槽）；部分指定只覆盖指定项。 */
export interface CanvasInput {
  keyboard?: CanvasInputKeyboard;
  pointer?: CanvasInputPointer;
}

/** 解析后的指针配置（controller 槽的读面形状；两键恒有值）。 */
export interface ResolvedInputPointer {
  emptyDrag: 'pan' | 'box';
  boxModifier: 'ctrl' | 'meta' | 'alt';
}

/** 指针缺省（spec §4.1）：plain 空画布拖=平移，框选修饰键=Ctrl。 */
export const DEFAULT_INPUT_POINTER: ResolvedInputPointer = {
  emptyDrag: 'pan',
  boxModifier: 'ctrl',
};

/** 部分对象→完整配置：**未指定的键取缺省，不沿用上一次值**（声明式语义——
 * 部分指定只覆盖指定项，其余按缺省解析；显式 `undefined` 同未指定）。 */
export function resolveInputPointer(pointer?: CanvasInputPointer): ResolvedInputPointer {
  return {
    emptyDrag: pointer?.emptyDrag ?? DEFAULT_INPUT_POINTER.emptyDrag,
    boxModifier: pointer?.boxModifier ?? DEFAULT_INPUT_POINTER.boxModifier,
  };
}
