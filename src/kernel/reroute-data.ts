/** reroute 中继点数据操作（票 11；票 13 自 reroute.ts 抽出守 400 行红线——数据面
 * 与交互机/命中几何分文件）：不可变值语义的插入/移动/摘除，末点摘除回落到语义边
 * 投影形（reroutes 键落回 undefined）。公开面经 reroute.ts 再导出不变。 */
import type { CanvasEdge, CanvasGraphState } from './types';
import type { Point } from './viewport';
import { semanticEdge } from './serialize';

/** 边 reroutes 数组的非改写读取（缺省空数组语义单点）。 */
export function reroutesOf(edge: CanvasEdge): Point[] {
  return edge.reroutes ?? [];
}

/** map 途经表：单边命中改写、其余原引用（结构共享单点——三个数据操作共用）。
 * 末点摘除（write 返 undefined）=语义边投影形落回（semanticEdge 单源共用）。 */
function withEdgeReroutes(
  graph: CanvasGraphState,
  edgeId: string,
  write: (points: Point[]) => Point[] | undefined,
): CanvasGraphState {
  let changed = false;
  const edges = graph.edges.map((edge) => {
    if (edge.id !== edgeId) return edge;
    const next = write([...reroutesOf(edge)]);
    changed = true;
    return next === undefined ? semanticEdge(edge) : { ...edge, reroutes: next };
  });
  if (!changed) return graph;
  return { ...graph, edges };
}

/** 在 index 处插入中继点（0..length——分段序直入）；边不存在或序越界=同引用。 */
export function insertReroute(
  graph: CanvasGraphState,
  edgeId: string,
  index: number,
  point: Point,
): CanvasGraphState {
  const current = graph.edges.find((e) => e.id === edgeId)?.reroutes ?? [];
  if (index < 0 || index > current.length) return graph;
  return withEdgeReroutes(graph, edgeId, (points) => {
    points.splice(index, 0, point);
    return points;
  });
}

/** 改写 index 处中继点坐标；同值/边不存在/序越界=同引用。 */
export function moveReroute(
  graph: CanvasGraphState,
  edgeId: string,
  index: number,
  point: Point,
): CanvasGraphState {
  const current = graph.edges.find((e) => e.id === edgeId)?.reroutes ?? [];
  const hit = current[index];
  if (hit === undefined) return graph;
  if (hit.x === point.x && hit.y === point.y) return graph;
  return withEdgeReroutes(graph, edgeId, (points) => {
    points[index] = point;
    return points;
  });
}

/** 摘除 index 处中继点（末点摘除即散——reroutes 键落回 undefined）；无命中=同引用。 */
export function removeReroute(
  graph: CanvasGraphState,
  edgeId: string,
  index: number,
): CanvasGraphState {
  const current = graph.edges.find((e) => e.id === edgeId)?.reroutes ?? [];
  if (current[index] === undefined) return graph;
  return withEdgeReroutes(graph, edgeId, (points) => {
    points.splice(index, 1);
    return points.length > 0 ? points : undefined;
  });
}
