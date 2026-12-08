/** 选区复制纯函数（票 03）：Alt 拖拽复制与 Mod+D 的共同计算核——选中节点、两端
 * 都在选中的内部边、完整被选中的组；外部边不带入；节点 data 与剪贴板同口径
 * 按键引用搬运（深拷留给宿主可序列化保证），宿主 nodeStates 旁挂永不进入本函数。
 * id 经注入分配器取（kernel 无全局计数器——pasteClipboard 同款契约：分配器对
 * 传入图[含本次已落新对象]返回不冲突新 id；门面实现即 ids.ts 的查重跳号闭包）。
 * 组框=原组框随成员同 offset 平移（不按成员重算——保持宿主既有组留白/尺寸）；
 * 组复制门限=全体成员都被复制（部分选中的组不复制，组框不悬空）。
 * 保留型节点（子图占位/边界代理）不复制（剪贴板同款裁定：子图记录不随节点走，
 * 复制占位会产孤儿）；空选区/全是不存在 id=同图引用 no-op、空新集。
 * 纯函数：零 DOM 零 Svelte，传入图不改动。 */
import type { CanvasEdge, CanvasGraphState, CanvasGroup, CanvasNode } from './types';
import type { Point } from './viewport';
import { addEdge, addNode } from './graph';
import { isReservedNode } from './subgraph-ports';
import { shiftExpandedBounds } from './group-collapse';

/** 复制 id 分配器（kernel 信任契约：对传入累积图返回不冲突新 id；组 id 亦走查重，
 * 组记录以追加后图为准——同次复制多组之间也不撞号）。 */
export interface DuplicateIdAllocator {
  nodeId(graph: CanvasGraphState): string;
  edgeId(graph: CanvasGraphState): string;
  groupId(graph: CanvasGraphState): string;
}

/** 复制选项：offset=全副本平移量（Alt 拖拽起手用零偏移——副本压原位上跟手；
 * Mod+D 由门面给 PASTE_OFFSET_PX 一档）；alloc=新 id 来源（必填——内核无计数器）。 */
export interface DuplicateSelectionOptions {
  offset?: Point;
  alloc: DuplicateIdAllocator;
}

/** 复制结果：新图 + 副本节点 id 集（即复制后的新选区——边/组 id 不在选区面）。
 * no-op 时 graph 与传入同引用、newIds 空集（调用方据此零快照）。 */
export interface DuplicateResult {
  graph: CanvasGraphState;
  newIds: ReadonlySet<string>;
}

/** 机内零偏移（Alt 拖拽起手：副本压原位上，随后由拖动位移带离）。 */
const ZERO_OFFSET: Point = { x: 0, y: 0 };

/** 复制计算（纯函数）：三趟分别落节点/内部边/完整组；空来源同引用 no-op。 */
export function duplicateSelection(
  graph: CanvasGraphState,
  selected: ReadonlySet<string>,
  options: DuplicateSelectionOptions,
): DuplicateResult {
  const sources = graph.nodes.filter((n) => selected.has(n.id) && !isReservedNode(n));
  if (sources.length === 0) return { graph, newIds: new Set() };
  const ctx: CopyContext = { offset: options.offset ?? ZERO_OFFSET, alloc: options.alloc };
  const copied = copyNodes(graph, sources, ctx);
  const withEdges = copyInternalEdges(copied.graph, graph.edges, copied.idMap, ctx);
  const withGroups = copyGroups(withEdges, graph.groups, copied.idMap, ctx);
  return { graph: withGroups, newIds: copied.newIds };
}

/** 复制上下文（offset+分配器一包——守 4 参数红线）。 */
interface CopyContext {
  offset: Point;
  alloc: DuplicateIdAllocator;
}

/** 节点趟：新 id + 平移；data 引用原样搬运（与 clipboardFromSelection 同口径）。 */
function copyNodes(
  graph: CanvasGraphState,
  sources: readonly CanvasNode[],
  ctx: CopyContext,
): { graph: CanvasGraphState; idMap: Map<string, string>; newIds: Set<string> } {
  let next = graph;
  const idMap = new Map<string, string>();
  const newIds = new Set<string>();
  for (const node of sources) {
    const copy: CanvasNode = {
      ...node,
      id: ctx.alloc.nodeId(next),
      x: node.x + ctx.offset.x,
      y: node.y + ctx.offset.y,
    };
    idMap.set(node.id, copy.id);
    newIds.add(copy.id);
    next = addNode(next, copy);
  }
  return { graph: next, idMap, newIds };
}

/** 边趟：两端都被复制的边才复制（内部边）；外部边静默跳过（不炸）。 */
function copyInternalEdges(
  graph: CanvasGraphState,
  edges: readonly CanvasEdge[],
  idMap: ReadonlyMap<string, string>,
  ctx: CopyContext,
): CanvasGraphState {
  let next = graph;
  for (const edge of edges) {
    const from = idMap.get(edge.from.nodeId);
    const to = idMap.get(edge.to.nodeId);
    if (from === undefined || to === undefined) continue;
    const copy: CanvasEdge = {
      ...edge,
      id: ctx.alloc.edgeId(next),
      from: { nodeId: from, portId: edge.from.portId },
      to: { nodeId: to, portId: edge.to.portId },
    };
    if (edge.reroutes !== undefined) copy.reroutes = offsetPoints(edge.reroutes, ctx.offset);
    next = addEdge(next, copy);
  }
  return next;
}

/** 组趟：成员全体被复制才复制（部分选中的组不复制）；组框与成员同 offset 平移，
 * 折叠组的展开框同步平移（票 10——副本展开不歪），让位移位表属原组重排记录不随
 * 副本走（键指向原节点，摘除）。 */
function copyGroups(
  graph: CanvasGraphState,
  groups: readonly CanvasGroup[],
  idMap: ReadonlyMap<string, string>,
  ctx: CopyContext,
): CanvasGraphState {
  let next = graph;
  for (const group of groups) {
    if (group.memberIds.length === 0 || !group.memberIds.every((id) => idMap.has(id))) continue;
    const copy: CanvasGroup = {
      ...group,
      id: ctx.alloc.groupId(next),
      memberIds: group.memberIds.map((id) => idMap.get(id)!),
      x: group.x + ctx.offset.x,
      y: group.y + ctx.offset.y,
    };
    delete copy.collapseShifts;
    const shifted = shiftExpandedBounds(copy, ctx.offset.x, ctx.offset.y);
    next = { ...next, groups: [...next.groups, shifted] };
  }
  return next;
}

/** 边中继点随副本平移（绝对图坐标——不随动会挂在原节点附近）。 */
function offsetPoints(points: readonly Point[], offset: Point): Point[] {
  return points.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y }));
}
