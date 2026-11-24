/** 观察窗验收页（票 17）·图签名（宿主取证面）：把节点几何/宽高/边连通与 reroute
 * 点一起规范成串，再压成短 hash。语义 hash（kernel semanticHash）故意不含布局，
 * 不能拿来证明「只读下拖动没生效」——本签名才吃 x/y/reroutes。 */
export function graphSignature(graph) {
  const nodes = graph.nodes
    .map((node) => [node.id, node.typeId, node.x, node.y, node.width ?? null, node.height ?? null])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const edges = graph.edges
    .map((edge) => [
      edge.id,
      edge.from.nodeId,
      edge.from.portId,
      edge.to.nodeId,
      edge.to.portId,
      edge.reroutes ?? null,
    ])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return JSON.stringify({ nodes, edges });
}

/** djb2 十六进制（读数用短 hash；比较仍可对全串）。 */
export function hashText(text) {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** 图中仍有中继点的边数（「reroute 零清空」读数）。 */
export function rerouteCount(graph) {
  return graph.edges.filter((edge) => (edge.reroutes?.length ?? 0) > 0).length;
}
