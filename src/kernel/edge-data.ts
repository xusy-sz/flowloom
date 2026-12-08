/** 边宿主数据内核面（票 15，spec §4.6/D2）：边 data 住语义半边——序列化往返、
 * semanticHash 纳入、剪贴板随边复制；本模块只承载命令式浅合并写入（与节点
 * updateNodeData 同口径：未知边/空 patch=同引用 no-op，门面据此零快照）。
 * 内核不解释 data 形状（schema 无关红线）；深拷可序列化由宿主保证。
 * 外部写入面不变：applyExternal 仍只吃节点变化，边数据只经 setEdgeData 用户手势。 */
import type { CanvasGraphState } from './types';

/** 边数据浅合并（票 15）：patch 键覆写、其余键保留；同引用 no-op 契约——
 * 未知边 id 或空 patch（无键）返回原图，门面据此零快照零通知。
 * 返回新图时恰为新边对象（其余边结构共享），一次命令=一张快照由调用方收口。 */
export function updateEdgeData(
  graph: CanvasGraphState,
  edgeId: string,
  patch: Readonly<Record<string, unknown>>,
): CanvasGraphState {
  if (Object.keys(patch).length === 0) return graph;
  if (!graph.edges.some((edge) => edge.id === edgeId)) return graph;
  const edges = graph.edges.map((edge) =>
    edge.id === edgeId ? { ...edge, data: { ...edge.data, ...patch } } : edge,
  );
  return { ...graph, edges };
}
