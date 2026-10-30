/** 缩放档解析纯函数（票 20，吃 19 §2）：`viewport.scale` → 渲染保真度档位。
 * 零 DOM / 零 Svelte / 零依赖（引擎无关红线——kernel 层）。
 *
 * 档位模型：三档 `full | mid | low`，缺省 `lowBelowScale=0.3`、`midBelowScale=0.6`；
 * **闭区间**（`scale <= 阈值` 算低一档——与 09 剔除闭区间同向）。两档=`midBelowScale:
 * false`。无回差：档位是当前 scale 的纯函数，不记历史（19 §2）。
 *
 * 归一（不抛）：
 * - `scale` 非有限或 ≤ 0 → `'full'`（不可判定=fail-open，与 09 同向）；
 * - 阈值非有限 / < 0 → 缺省值；`mid <= low` → 中间档关闭；
 * - 阈值无上限：设到视口上限之上即「常驻低配」（强制低配，19 §1）。 */

/** 缩放档位（实际渲染档——逐节点覆盖后可能高于基准档）。 */
export type LodTier = 'full' | 'mid' | 'low';

/** 低配档缺省阈值（`scale <= 0.3` → low）。 */
export const LOD_DEFAULT_LOW_BELOW_SCALE = 0.3;
/** 中间档缺省阈值（`scale <= 0.6` → mid）。 */
export const LOD_DEFAULT_MID_BELOW_SCALE = 0.6;

/** 归一后的阈值（`midBelowScale=false`=不设中间档）。 */
export interface ResolvedLodThresholds {
  lowBelowScale: number;
  midBelowScale: number | false;
}

/** 阈值入参（宿主 `LodOptions` 的阈值半边；缺省见常量）。 */
export interface LodThresholdOptions {
  lowBelowScale?: number;
  midBelowScale?: number | false;
}

/** 归一阈值（不抛）：非有限/负值回落缺省；mid<=low 关闭中间档。 */
export function resolveLodThresholds(opts?: LodThresholdOptions): ResolvedLodThresholds {
  const low = nonNegativeOr(opts?.lowBelowScale, LOD_DEFAULT_LOW_BELOW_SCALE);
  const mid = opts?.midBelowScale;
  if (mid === false) return { lowBelowScale: low, midBelowScale: false };
  const resolved = nonNegativeOr(mid, LOD_DEFAULT_MID_BELOW_SCALE);
  return { lowBelowScale: low, midBelowScale: resolved <= low ? false : resolved };
}

/** 阈值归一工具：非有限/负值 → 缺省（0 是合法值）。 */
function nonNegativeOr(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) return fallback;
  return value;
}

/** 当前缩放落在哪一档（闭区间；scale 不可判定 → full；无回差）。 */
export function resolveLodTier(scale: number, thresholds: ResolvedLodThresholds): LodTier {
  if (!Number.isFinite(scale) || scale <= 0) return 'full';
  if (scale <= thresholds.lowBelowScale) return 'low';
  if (thresholds.midBelowScale !== false && scale <= thresholds.midBelowScale) return 'mid';
  return 'full';
}
