/** 外部摄入·删除列（票 04 自 external.ts 分出守 400 行红线）：节点删除先行并级联
 * 边/组（graph.ts 单实现），边/组删除列叠在级联结果上；缺位=静默 no-op（真源销账
 * 幂等）。保留型占位与挂其上的机器边不得经外部门销账（真源不识画布机器面——静默
 * 级联毁子图组织不可撤销）：严格路 fail-loud、resilient 路剔出该 id 余照删。
 * isReservedMember 同在此导出（外部写入守卫共用单点）。 */
import type { CanvasGraphState } from './types';
import { edgeById, removeNodes } from './graph';
import { isReservedNode } from './subgraph-ports';
import type { ExternalChangeSet } from './external';

export function removeExternal(
  graph: CanvasGraphState,
  changes: ExternalChangeSet,
  resilient: boolean,
): CanvasGraphState {
  const nodeIds = filterRemovable(
    changes.nodes?.remove ?? [],
    (id) => isReservedMember(graph, id),
    'nodes.remove',
    resilient,
  );
  const base = nodeIds.size > 0 ? removeNodes(graph, nodeIds) : graph;
  const edgeIds = filterRemovable(
    changes.edges?.remove ?? [],
    machineEdgeOf(graph),
    'edges.remove',
    resilient,
  );
  const edges = withoutIds(base.edges, edgeIds, (e) => e.id);
  const groups = withoutIds(base.groups, new Set(changes.groups?.remove ?? []), (g) => g.id);
  if (edges === base.edges && groups === base.groups) return base;
  return { ...base, edges, groups };
}

/** 删除列保留型守卫（单实现：节点面=占位销账级联毁子图记录、边面=机器边销账拆
 * 边界配对）——严格路 fail-loud 指明 id、resilient 路剔出保留型余照删。 */
function filterRemovable(
  ids: readonly string[],
  offending: (id: string) => boolean,
  column: string,
  resilient: boolean,
): ReadonlySet<string> {
  const hit = ids.filter(offending);
  if (hit.length === 0) return new Set(ids);
  if (!resilient) {
    throw new Error(
      `变更单 ${column}：保留型不得经外部门销账（${hit.join('、')}）` +
        `——子图占位/代理是画布机器面，名单请自剥离（删子图走画布内删占位）`,
    );
  }
  return new Set(ids.filter((id) => !hit.includes(id)));
}

/** 机器边判定（任一端挂保留型节点——子图边界配对的内侧/外侧两条腿）。 */
function machineEdgeOf(graph: CanvasGraphState): (id: string) => boolean {
  return (id) => {
    const edge = edgeById(graph, id);
    return (
      edge !== undefined &&
      (isReservedMember(graph, edge.from.nodeId) || isReservedMember(graph, edge.to.nodeId))
    );
  };
}

/** 按 id 集过滤（无命中保原数组引用——no-op 契约）。 */
function withoutIds<T>(items: T[], ids: ReadonlySet<string>, idOf: (item: T) => string): T[] {
  if (!items.some((item) => ids.has(idOf(item)))) return items;
  return items.filter((item) => !ids.has(idOf(item)));
}

/** 保留型成员判定（图上查节点——节点/边/组三面守卫共用）。 */
export function isReservedMember(graph: CanvasGraphState, nodeId: string): boolean {
  const node = graph.nodes.find((n) => n.id === nodeId);
  return node !== undefined && isReservedNode(node);
}
