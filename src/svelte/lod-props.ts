/** 缩放档 options 声明面（票 20，吃 19 §1/§2 与 21 §6）：纯数据 + 呈现透传，
 * 零 kernel 依赖（focus-props 先例）。`CanvasView` 的 `lod` prop 值型——不传/false
 * 零变化；`true`=三档缺省；对象档改阈值与宿主点名项。LOD 是纯声明式渲染旁挂面：
 * 不进图数据、undo、序列化、`semanticHash`、`getState()`；无 controller 面
 * （不加 `setLod`/`getLod`）；多画布各自解析，无共享模块态。 */

/** 缩放档选项（`lod: true` 的缺省展开面）。 */
export interface LodOptions {
  /** `scale <= 此值` → 低配档；缺省 0.3。非有限/负值回落缺省；无上限
   * （设到视口上限之上=常驻低配）。 */
  lowBelowScale?: number;
  /** `scale <= 此值` → 中间档；缺省 0.6；`false`=不设中间档（两档）；
   * mid <= low 归一为关闭中间档。 */
  midBelowScale?: number | false;
  /** 宿主点名恒全量的节点 id（只影响保真度，**不强制挂载**——剔除仍决定成员）。 */
  fullIds?: readonly string[];
  /** 选中是否回全量（缺省 true=19 基线）。`false`=选中只保留选中视觉（21/22
   * 抬升查看用：底层节点保持当前档，细节卡独占全量渲染）。 */
  selectionFull?: boolean;
}

/** `CanvasView.lod` prop 值型（opt-in 开关与对象档同形）。 */
export type LodProp = boolean | LodOptions;
