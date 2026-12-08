/** 间距手柄几何（票 07）：从选中节点推导轴序相邻对与手柄屏幕锚点——GapHandles
 * 组件只做渲染与指针接线。v1 只处理**普通节点**：保留型（子图占位/边界代理）与
 * 组内成员不参与——**已知偏差并有意保留**（票 07 裁定）：推移组内成员而组框不动
 * 会留下悬在旧位置的组框，比没有手柄更糟；组框整体平移不在本票范围（宿主可用
 * 分布/对齐命令）。交叉轴投影需交叠到较小节点尺寸的一半才认作同排/同列
 * （「够成行/列」的单一阈值）。
 * 轴序=orderedAxisNodes（与分布命令同一排序）；间隙=gapBetween（与 distributeNodes
 * 同一「边到边」定义）；相邻对=轴序连续两项，间隙为负（重叠）不出手柄（0 仍可
 * 拉出——拖到 0 时手柄不会中途消失）。坐标域=画布容器左上原点（graphToScreen
 * 同 SelectionToolbox 宿主 overlay 契约）。 */
import type { CanvasGroup, CanvasNode, CanvasViewport, DefSource } from '../kernel/index';
import {
  gapBetween,
  graphToScreen,
  isReservedNode,
  nodeRect,
  orderedAxisNodes,
} from '../kernel/index';

/** 手柄轴（分布轴同名语义：horizontal=左右间隙、vertical=上下间隙）。 */
export type GapAxis = 'horizontal' | 'vertical';

/** 同排/同列判据：交叉轴交叠 ≥ 较小节点交叉尺寸的此比例（够成行/列）。 */
export const GAP_ROW_OVERLAP = 0.5;

export interface GapHandleView {
  /** 稳定 DOM key（轴+相邻节点对——拖动中原样复用，不换元素）。 */
  key: string;
  axis: GapAxis;
  /** 轴序段号（=前一个节点下标——拖动/推移的段索引）。 */
  segment: number;
  /** 手柄屏幕坐标（画布容器左上原点）。 */
  x: number;
  y: number;
  /** 当前边到边间隙（图坐标 px——拖拽起点与 ARIA 读数）。 */
  gap: number;
}

/** 参与手柄的普通节点：保留型与组内成员剔除（v1 边界见模块头注）。 */
export function gapHandleNodes(
  nodes: readonly CanvasNode[],
  groups: readonly CanvasGroup[],
): CanvasNode[] {
  const grouped = new Set<string>();
  for (const group of groups) for (const id of group.memberIds) grouped.add(id);
  return nodes.filter((node) => !isReservedNode(node) && !grouped.has(node.id));
}

/** 手柄视图：横/纵两轴各扫一遍轴序相邻对，过滤负间隙与交叉轴交叠不足者。 */
export function gapHandles(
  source: DefSource,
  nodes: readonly CanvasNode[],
  viewport: CanvasViewport,
): GapHandleView[] {
  if (nodes.length < 2) return [];
  return [
    ...axisHandles(source, nodes, 'horizontal', viewport),
    ...axisHandles(source, nodes, 'vertical', viewport),
  ];
}

/** 单轴手柄：轴序相邻两项成段（同一排序源=分布命令），锚=间隙中点+交叠带中线。 */
function axisHandles(
  source: DefSource,
  nodes: readonly CanvasNode[],
  axis: GapAxis,
  viewport: CanvasViewport,
): GapHandleView[] {
  const ordered = orderedAxisNodes(nodes, axis);
  const vertical = axis === 'vertical';
  const views: GapHandleView[] = [];
  for (let i = 0; i < ordered.length - 1; i++) {
    const before = ordered[i]!;
    const after = ordered[i + 1]!;
    const gap = gapBetween(source, before, after, axis);
    if (gap < 0 || crossOverlap(source, before, after, axis) < GAP_ROW_OVERLAP) continue;
    const first = nodeRect(source, before);
    const second = nodeRect(source, after);
    const main = vertical
      ? (first.y + first.height + second.y) / 2
      : (first.x + first.width + second.x) / 2;
    const crossStart = vertical ? Math.max(first.x, second.x) : Math.max(first.y, second.y);
    const crossEnd = vertical
      ? Math.min(first.x + first.width, second.x + second.width)
      : Math.min(first.y + first.height, second.y + second.height);
    const point = vertical
      ? { x: (crossStart + crossEnd) / 2, y: main }
      : { x: main, y: (crossStart + crossEnd) / 2 };
    const screen = graphToScreen(viewport, point);
    views.push({
      key: `${axis}:${before.id}:${after.id}`,
      axis,
      segment: i,
      x: screen.x,
      y: screen.y,
      gap,
    });
  }
  return views;
}

/** 交叉轴交叠比（交叠长/较小交叉尺寸；无交叠 0，完全重合 1）。 */
function crossOverlap(
  source: DefSource,
  before: CanvasNode,
  after: CanvasNode,
  axis: GapAxis,
): number {
  const first = nodeRect(source, before);
  const second = nodeRect(source, after);
  if (axis === 'vertical') {
    const overlap =
      Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x);
    return ratio(overlap, Math.min(first.width, second.width));
  }
  const overlap =
    Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y);
  return ratio(overlap, Math.min(first.height, second.height));
}

function ratio(overlap: number, smaller: number): number {
  return smaller > 0 ? Math.max(0, overlap) / smaller : 0;
}
