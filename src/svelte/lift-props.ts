/** 抬升查看 options 声明面（票 22，21 §7；focus-props / lod-props 先例）：纯数据 +
 * 呈现透传，零 kernel 依赖。`CanvasView.lift` prop 的值型——不传/`false` 零变化
 * （DOM 逐字同今天、无 `data-fl-lift*`）；`true`=缺省上限框；对象档改上限框与边距。
 * 抬升是纯声明式渲染旁挂面：不进图数据、undo、序列化、`semanticHash`；卡片渲染
 * 归视图层，controller 只持 liftedId 侧车。 */

/** 卡片上限框（含 32px 标题条）。 */
export interface LiftMaxSize {
  width: number;
  height: number;
}

/** 抬升选项（`lift: true` 的缺省展开面）。 */
export interface LiftOptions {
  /** 卡片上限框（含标题条），缺省 { width: 560, height: 420 }；逐维坏值回落缺省
   * （非有限/≤0）。 */
  maxSize?: LiftMaxSize;
  /** 卡片与画布边缘最小间距（屏幕 px），缺省 24；非有限回落缺省、负值 clamp 0。 */
  margin?: number;
}

/** `CanvasView.lift` prop 值型（opt-in 开关与对象档同形）。 */
export type LiftProp = boolean | LiftOptions;

/** 上限框缺省（21 §3 裁定：560×420 含标题条）。 */
export const LIFT_DEFAULT_MAX_SIZE: LiftMaxSize = { width: 560, height: 420 };

/** 卡片与视口边缘缺省间距（屏幕 px）。 */
export const LIFT_DEFAULT_MARGIN = 24;

/** 归一后的抬升选项（段内全必填）。 */
export interface ResolvedLiftOptions {
  maxSize: LiftMaxSize;
  margin: number;
}

/** 单维上限框归一：非有限/≤0 回落缺省。 */
function limitOf(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** 边距归一：非有限回落缺省、负值 clamp 0（0=贴边仍合法）。 */
function marginOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return LIFT_DEFAULT_MARGIN;
  return Math.max(0, value);
}

/** 缺省合并 + 坏值回落（undefined/false/true 皆取缺省——false 的面由消费方先判）。 */
export function resolveLiftOptions(option?: LiftProp): ResolvedLiftOptions {
  const opts = typeof option === 'object' && option !== null ? option : undefined;
  return {
    maxSize: {
      width: limitOf(opts?.maxSize?.width, LIFT_DEFAULT_MAX_SIZE.width),
      height: limitOf(opts?.maxSize?.height, LIFT_DEFAULT_MAX_SIZE.height),
    },
    margin: marginOf(opts?.margin),
  };
}
