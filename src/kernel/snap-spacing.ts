/** 等间距吸附求解（票 09，自 snap.ts 抽出守 400 行红线）：同行/同列候选对夹出
 * 主轴空档，移动盒居中后两侧间隙相等即吸附；输出 distance + crossPosition +
 * segments 供渲染层画括号与距离标签。纯函数零 DOM/零 Svelte。
 *
 * 契约：
 * - 候选对=两候选在主轴上有正空档（后缘先于前缘）、交叉轴中心距 ≤ 容差（图坐标，
 *   行/列是图拓扑不随缩放）；移动盒交叉轴中心也须在行/列容差内。
 * - 最小间距保护：居中后的间隙 < SNAP_SPACING_MIN_GAP 不吸附（防节点贴死）。
 * - 确定性：|delta| 最小者胜；严格小于才替换——同幅并列取输入序在前的候选对。
 * - 只吃渲染层剔除后的候选集（不做空间索引/全图扫描）；pair 扫描 O(C²) 但 C 是
 *   可视候选数（票 09 只取可见/钉住候选）。 */
import type { Rect } from './geometry';
import type { SnapRect } from './snap';

/** 等间距同行/同列判定：交叉轴中心距容差（图坐标 px，票 09——行是图拓扑，不随缩放）。 */
export const SNAP_SPACING_CROSS_TOLERANCE = 28;

/** 等间距最小间隙（图坐标 px，票 09）：居中后的间隙小于此值不吸附（防贴死）。 */
export const SNAP_SPACING_MIN_GAP = 8;

/** 等间距方向轴（票 09）：horizontal=同行左右间隙，vertical=同列上下间隙。 */
export type SnapSpacingAxis = 'horizontal' | 'vertical';

/** 等间距标注段（图坐标起止——沿间距方向轴的间隙区间）。 */
export interface SpacingSegment {
  from: number;
  to: number;
}

/** 等间距参考线（票 09）：axis=间距方向轴，distance=等距值，crossPosition=标注所在
 * 的交叉轴位置（同行=行心 y、同列=列心 x），segments=左右/上下两段间隙起止。 */
export interface SpacingSnapGuide {
  kind: 'spacing';
  axis: SnapSpacingAxis;
  distance: number;
  crossPosition: number;
  segments: readonly SpacingSegment[];
}

/** 等间距胜出者（snap.ts 的轴胜出联合的 spacing 臂）。 */
export interface SpacingPick {
  kind: 'spacing';
  delta: number;
  guide: SpacingSnapGuide;
}

/** 等间距求解参数（一包传递——守 4 参数红线）。 */
export interface SpacingQuery {
  box: Rect;
  candidates: readonly SnapRect[];
  axis: SnapSpacingAxis;
  threshold: number;
}

/** 等间距最近候选对：两两候选在主轴夹出正空档、交叉轴同行/同列，移动盒居中；
 * 严格小于才替换=同幅并列取先遇到的候选对（输入序稳定）。 */
export function bestSpacing(query: SpacingQuery): SpacingPick | undefined {
  let best: SpacingPick | undefined;
  let bestAbs = Infinity;
  for (let i = 0; i < query.candidates.length; i += 1) {
    for (let j = i + 1; j < query.candidates.length; j += 1) {
      const pick = spacingPick(query, query.candidates[i]!, query.candidates[j]!);
      if (pick === undefined) continue;
      const abs = Math.abs(pick.delta);
      if (abs < bestAbs) {
        best = pick;
        bestAbs = abs;
      }
    }
  }
  return best;
}

/** 候选对→等间距胜出（票 09）：主轴正空档居中后的间隙 ≥ 最小间距、交叉轴中心距在
 * 同行/同列容差内、修正量在屏幕阈值折图单位内，三者同时满足才成立。 */
function spacingPick(query: SpacingQuery, a: SnapRect, b: SnapRect): SpacingPick | undefined {
  const main = mainAxisOf(query.axis);
  const cross = crossAxisOf(query.axis);
  const ordered = startOf(a, main) <= startOf(b, main);
  const first = ordered ? a : b;
  const second = ordered ? b : a;
  const from = endOf(first, main);
  const to = startOf(second, main);
  const size = sizeOf(query.box, main);
  const gap = (to - from - size) / 2;
  if (gap < SNAP_SPACING_MIN_GAP) return undefined;
  const row = (centerOf(first, cross) + centerOf(second, cross)) / 2;
  if (Math.abs(centerOf(query.box, cross) - row) > SNAP_SPACING_CROSS_TOLERANCE) {
    return undefined;
  }
  const target = from + gap;
  const delta = target - startOf(query.box, main);
  if (Math.abs(delta) > query.threshold) return undefined;
  return {
    kind: 'spacing',
    delta,
    guide: {
      kind: 'spacing',
      axis: query.axis,
      distance: gap,
      crossPosition: row,
      segments: [
        { from, to: target },
        { from: target + size, to },
      ],
    },
  };
}

/** 间距方向→主轴：horizontal 间隙沿 x，vertical 间隙沿 y。 */
function mainAxisOf(axis: SnapSpacingAxis): 'x' | 'y' {
  return axis === 'horizontal' ? 'x' : 'y';
}

/** 间距方向→交叉轴（行心/列心所在轴）。 */
function crossAxisOf(axis: SnapSpacingAxis): 'x' | 'y' {
  return axis === 'horizontal' ? 'y' : 'x';
}

/** 矩形主轴起/止/尺寸/中心（spacing 几何四个小工具，免散落轴三元）。 */
function startOf(rect: Rect, axis: 'x' | 'y'): number {
  return axis === 'x' ? rect.x : rect.y;
}

function endOf(rect: Rect, axis: 'x' | 'y'): number {
  return startOf(rect, axis) + sizeOf(rect, axis);
}

function sizeOf(rect: Rect, axis: 'x' | 'y'): number {
  return axis === 'x' ? rect.width : rect.height;
}

function centerOf(rect: Rect, axis: 'x' | 'y'): number {
  return startOf(rect, axis) + sizeOf(rect, axis) / 2;
}
