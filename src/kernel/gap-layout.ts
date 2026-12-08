/** 间距几何（票 07）：间距手柄与分布命令共用的**单一间隙定义**——间隙=相邻节点
 * 沿轴的边到边距离，链式落位从轴序首节点（位置不动）起逐位「尺寸+gap」步进。
 * 分布命令（layout.ts distributeNodes）只是把 gap 反算成「首末不动」的等间隙再走
 * 同一条链——两处不各写一套间距公式（票 07 红线）。
 * 两个公共纯函数：distributeWithGap=给定 gap 的整链落位；dragGapSegment=拖动一段
 * 间隙时的增量落位（前缀不动、后缀整体平移——后续各段间隙原样，不二次均分）。
 * 都只回目标坐标表（节点 id→绝对坐标），图写入归门面批量位置路（票 07 手势帧
 * 不落快照）；v1 只处理普通节点，组框/子图占位几何不在本模块。零 DOM/零词表
 * 分支（尺寸经 DefSource 派生——票 21 widget 长高/票 26 折叠高随动）。
 * 轴序稳定升序（平局保图序）；空集/单节点=空目标表（无落位可谈）。 */
import type { CanvasNode } from './types';
import { nodeSize } from './geometry';
import type { DefSource } from './geometry';
import type { DistributeAxis } from './layout';
import type { Point } from './viewport';

/** 拖动一段间隙的目标（segment=轴序相邻对的左/上节点下标；gap=目标边到边间隙，
 * 图坐标 px）。 */
export interface GapDragOptions {
  segment: number;
  gap: number;
}

/** 轴序（分布/手柄共用）：按轴位置稳定升序——平局保图序（排序稳定性契约）。 */
export function orderedAxisNodes(nodes: readonly CanvasNode[], axis: DistributeAxis): CanvasNode[] {
  const vertical = axis === 'vertical';
  return [...nodes].sort((a, b) => (vertical ? a.y - b.y : a.x - b.x));
}

/** 主轴尺寸（横向吃宽、纵向吃高——派生尺寸单源 nodeSize）。 */
export function axisExtent(source: DefSource, node: CanvasNode, axis: DistributeAxis): number {
  const size = nodeSize(source, node);
  return axis === 'vertical' ? size.height : size.width;
}

/** 相邻两节点沿轴的边到边间隙（有符号：重叠为负——分布命令的等间隙反算与手柄
 * 的间隙读数共用同一读数）。 */
export function gapBetween(
  source: DefSource,
  before: CanvasNode,
  after: CanvasNode,
  axis: DistributeAxis,
): number {
  if (axis === 'vertical') {
    return after.y - (before.y + axisExtent(source, before, axis));
  }
  return after.x - (before.x + axisExtent(source, before, axis));
}

/** 链式落位（分布/间距手柄单源）：轴序首节点轴位不动，其后每位=前位+前尺寸+gap；
 * 非主轴原样。返回节点 id→目标绝对坐标（含首节点——调用方按需过滤实动）；
 * 不足两节点无链可落=空表（no-op 面与单节点分布一致）。 */
export function gapChain(
  source: DefSource,
  ordered: readonly CanvasNode[],
  axis: DistributeAxis,
  gap: number,
): Map<string, Point> {
  const targets = new Map<string, Point>();
  if (ordered.length < 2) return targets;
  const vertical = axis === 'vertical';
  let cursor = vertical ? ordered[0]!.y : ordered[0]!.x;
  for (const node of ordered) {
    targets.set(node.id, vertical ? { x: node.x, y: cursor } : { x: cursor, y: node.y });
    cursor += axisExtent(source, node, axis) + gap;
  }
  return targets;
}

/** 固定间隙分布（票 07 内核纯函数）：乱序节点按轴序链式落位（首节点轴位锚定），
 * 相邻边到边间隙=给定 gap——与 distributeNodes 同一份几何（后者 gap=首末反算）。
 * 返回目标坐标表；空集/单节点空表。 */
export function distributeWithGap(
  source: DefSource,
  nodes: readonly CanvasNode[],
  axis: DistributeAxis,
  gap: number,
): Map<string, Point> {
  return gapChain(source, orderedAxisNodes(nodes, axis), axis, gap);
}

/** 拖动一段间隙（票 07 手势几何）：ordered 为轴序节点；第 segment 段（n_segment
 * 与 n_segment+1 之间）目标 gap，前缀（含 n_segment）不动，后缀（n_segment+1 起）
 * 整体平移 delta——后续各段间隙保持原样（「按顺序推移」而非重新均分）。返回目标
 * 坐标表；越界段/delta=0=空表（门面据此零写零快照）。 */
export function dragGapSegment(
  source: DefSource,
  ordered: readonly CanvasNode[],
  axis: DistributeAxis,
  options: GapDragOptions,
): Map<string, Point> {
  const index = options.segment;
  const before = ordered[index];
  const after = ordered[index + 1];
  if (before === undefined || after === undefined) return new Map();
  const delta = options.gap - gapBetween(source, before, after, axis);
  if (delta === 0) return new Map();
  const vertical = axis === 'vertical';
  const targets = new Map<string, Point>();
  for (let i = index + 1; i < ordered.length; i++) {
    const node = ordered[i]!;
    targets.set(
      node.id,
      vertical ? { x: node.x, y: node.y + delta } : { x: node.x + delta, y: node.y },
    );
  }
  return targets;
}
