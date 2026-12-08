/** 历史 diff 描述（票 05，spec §4.7）：按前后图快照差异返回判别联合，供时间线/宿主
 * 命名一次可撤销操作。纯函数、零状态、全深度比较——根容器与各子图记录的节点/边/组
 * 同口径参与（子图名变化归 rename，边界口变化归 data）；计数半边住 change-diff.ts。
 *
 * 判定纪律：
 * - 参数只带可格式化信息（数量/类型 id/组 id）——不挟图值、不挟 id 名单之外的载荷；
 * - 单类别=该类别 descriptor；多类别同变化= mixed（结构+布局先例）；无差异返回
 *   `data` 0 哨兵（时间线首格「初始版本」与防御路共用，不新增 union 成员）；
 * - 因果修剪：删节点引发的组成员修剪/组消散不额外计 group；删组只在成员仍存活
 *   （显式解组）时计 group；
 * - 布局类别按对象计：节点/组坐标=move、节点/组宽高=resize、边中继点=move；
 * 后续票的新操作映射进既有类别（复制=add-nodes、折叠组=collapse、边数据=data）。 */
import type { CanvasGraphState, CanvasNode } from './types';
import { diffGraph, type DiffTally } from './change-diff';

/** 变化类别词表（判别联合的 kind 集——时间线文案表键同源）。 */
export type ChangeKind =
  | 'add-nodes'
  | 'remove-nodes'
  | 'move'
  | 'resize'
  | 'connect'
  | 'disconnect'
  | 'rename'
  | 'group'
  | 'collapse'
  | 'data'
  | 'mixed';

/** 节点新增（typeIds=去重排序后的类型 id——参数可格式化）。 */
export interface AddNodesChange {
  readonly kind: 'add-nodes';
  readonly count: number;
  readonly typeIds: readonly string[];
}

/** 节点删除（typeIds 取删除前的类型 id）。 */
export interface RemoveNodesChange {
  readonly kind: 'remove-nodes';
  readonly count: number;
  readonly typeIds: readonly string[];
}

/** 移动（节点/组坐标+边中继点合计件数）。 */
export interface MoveChange {
  readonly kind: 'move';
  readonly count: number;
}

/** 尺寸（节点/组宽高合计件数）。 */
export interface ResizeChange {
  readonly kind: 'resize';
  readonly count: number;
}

/** 连接（边件数）。 */
export interface ConnectChange {
  readonly kind: 'connect';
  readonly count: number;
}

/** 断开（边件数）。 */
export interface DisconnectChange {
  readonly kind: 'disconnect';
  readonly count: number;
}

/** 改名（仅自定义标题/子图名的变更件数）。 */
export interface RenameChange {
  readonly kind: 'rename';
  readonly count: number;
}

/** 分组（受影响组记录数+组 id 名单）。 */
export interface GroupChange {
  readonly kind: 'group';
  readonly count: number;
  readonly groupIds: readonly string[];
}

/** 折叠（expanded=本笔全是展开；混合方向按折叠呈现）。 */
export interface CollapseChange {
  readonly kind: 'collapse';
  readonly count: number;
  readonly expanded: boolean;
}

/** 普通数据/结构载荷变更件数。 */
export interface DataChange {
  readonly kind: 'data';
  readonly count: number;
}

/** 多类别同变化（判定顺序确定，参数不细分——文案走「多项修改」）。 */
export interface MixedChange {
  readonly kind: 'mixed';
}

export type ChangeDescriptor =
  | AddNodesChange
  | RemoveNodesChange
  | MoveChange
  | ResizeChange
  | ConnectChange
  | DisconnectChange
  | RenameChange
  | GroupChange
  | CollapseChange
  | DataChange
  | MixedChange;

const NO_CHANGE: ChangeDescriptor = { kind: 'data', count: 0 };

/** 对比两图状态给出变化描述（单类别直达；多类别 mixed；无差异 data 0）。 */
export function describeChange(
  before: CanvasGraphState,
  after: CanvasGraphState,
): ChangeDescriptor {
  return toDescriptor(diffGraph(before, after));
}

/** 类别归并：零差异哨兵；恰一类直达；多类 mixed（固定检查序不影响单类结果）。
 * 折叠/展开（票 10 复核 P0）是手势级单一操作：其相位几何（组框压缩）与让位位移
 * 从属于该手势，不升级布局类别——有折叠即报 collapse，只有结构性/载荷变化才 mixed。
 * 组框缩放等非折叠布局变化仍按 move/resize 照常参与 mixed。 */
function toDescriptor(tally: DiffTally): ChangeDescriptor {
  const structural = structuralParts(tally);
  const payload = payloadParts(tally);
  const collapse = collapsePart(tally);
  if (collapse !== undefined) {
    return structural.length === 0 && payload.length === 0 ? collapse : { kind: 'mixed' };
  }
  const parts = [...structural, ...layoutParts(tally), ...payload];
  const first = parts[0];
  if (parts.length === 1 && first !== undefined) return first;
  return parts.length === 0 ? NO_CHANGE : { kind: 'mixed' };
}

/** 折叠类别（无折叠=undefined）：expanded=本笔全是展开（混合方向按折叠呈现）。 */
function collapsePart(tally: DiffTally): CollapseChange | undefined {
  if (tally.collapsed === 0) return undefined;
  return { kind: 'collapse', count: tally.collapsed, expanded: tally.folded === 0 };
}

function structuralParts(tally: DiffTally): ChangeDescriptor[] {
  const parts: ChangeDescriptor[] = [];
  if (tally.addedNodes.length > 0) {
    parts.push({
      kind: 'add-nodes',
      count: tally.addedNodes.length,
      typeIds: typeIdsOf(tally.addedNodes),
    });
  }
  if (tally.removedNodes.length > 0) {
    parts.push({
      kind: 'remove-nodes',
      count: tally.removedNodes.length,
      typeIds: typeIdsOf(tally.removedNodes),
    });
  }
  if (tally.connects > 0) parts.push({ kind: 'connect', count: tally.connects });
  if (tally.disconnects > 0) parts.push({ kind: 'disconnect', count: tally.disconnects });
  return parts;
}

function layoutParts(tally: DiffTally): ChangeDescriptor[] {
  const parts: ChangeDescriptor[] = [];
  if (tally.moved > 0) parts.push({ kind: 'move', count: tally.moved });
  if (tally.resized > 0) parts.push({ kind: 'resize', count: tally.resized });
  if (tally.groupIds.size > 0) {
    const groupIds = [...tally.groupIds].sort();
    parts.push({ kind: 'group', count: groupIds.length, groupIds });
  }
  return parts;
}

function payloadParts(tally: DiffTally): ChangeDescriptor[] {
  const parts: ChangeDescriptor[] = [];
  if (tally.renamed > 0) parts.push({ kind: 'rename', count: tally.renamed });
  if (tally.data > 0) parts.push({ kind: 'data', count: tally.data });
  return parts;
}

function typeIdsOf(nodes: readonly CanvasNode[]): string[] {
  return [...new Set(nodes.map((node) => node.typeId))].sort();
}
