/** 节点/边直连命令面（票 01 自 controller 抽出守 400 行红线——layout-actions/
 * subgraph-actions 先例）：addNode/removeNode/addEdge/moveNode/setNodeData/
 * toggleNodeCollapsed 的 kernel 接线，快照与通知统一经 host.mutate 收口（既有
 * 语义逐字不变：恰一张快照、no-op 同引用零快照）。公共门面只留一行委托——
 * 后续边数据（票 15 setEdgeData）与折叠（票 10）在此扩面，不再挤门面。 */
import type {
  CanvasEdge,
  CanvasGraphState,
  CanvasNode,
  DefSource,
  NodeLocks,
} from '../kernel/index';
import {
  addEdge,
  addNode,
  isEdgeFrozen,
  moveNode,
  nodeChrome,
  removeEdge as removeEdgeFromGraph,
  removeNode,
  toggleNodeCollapse,
  updateEdgeData,
  updateNodeData,
} from '../kernel/index';

export interface NodeEdgeHost {
  /** 当前容器视图（命令域镜头——票 10 导航面）。 */
  view(): CanvasGraphState;
  /** 派生尺寸查询源（content 档折叠判定吃 widget/词表几何）。 */
  source(): DefSource;
  /** 结构面锁单解析形（票 36——Delete 冻结边判据同源；票 14 剪断只读查询）。 */
  locks(): NodeLocks | undefined;
  /** 命令式变更收口（容器写回+恰一张快照+通知+选区修剪）。 */
  mutate(next: CanvasGraphState): void;
}

export class NodeEdgeCommands {
  constructor(private readonly host: NodeEdgeHost) {}

  addNode(node: CanvasNode): void {
    this.host.mutate(addNode(this.host.view(), node));
  }

  removeNode(nodeId: string): void {
    this.host.mutate(removeNode(this.host.view(), nodeId));
  }

  /** 单边删除（票 14 悬停剪断的命令面）：未知边同引用 no-op 返回 false（经
   * host.mutate 会白落一张快照——先自查）；删成恰一张快照，选区经 mutate 修剪。
   * 只读姿态只拦用户手势（渲染层隐藏剪断钮），程序化面恒放行（removeNode 同款）。 */
  removeEdge(edgeId: string): boolean {
    const view = this.host.view();
    const next = removeEdgeFromGraph(view, edgeId);
    if (next === view) return false;
    this.host.mutate(next);
    return true;
  }

  /** 边冻结查询（票 14 剪断工具**渲染层内部缝**）：与 Delete 同一 isEdgeFrozen
   * 单点（任一端节点锁定=冻结）；只读查询零通知零快照。 */
  isEdgeLocked(edgeId: string): boolean {
    const view = this.host.view();
    const edge = view.edges.find((candidate) => candidate.id === edgeId);
    return edge !== undefined && isEdgeFrozen(this.host.locks(), view, edge);
  }

  addEdge(edge: CanvasEdge): void {
    this.host.mutate(addEdge(this.host.view(), edge));
  }

  moveNode(nodeId: string, x: number, y: number): void {
    this.host.mutate(moveNode(this.host.view(), nodeId, x, y));
  }

  /** 数据浅合并：同引用 no-op 零快照（kernel updateNodeData 契约）。 */
  setNodeData(nodeId: string, patch: Readonly<Record<string, unknown>>): void {
    const next = updateNodeData(this.host.view(), nodeId, patch);
    if (next === this.host.view()) return;
    this.host.mutate(next);
  }

  /** 边宿主数据浅合并（票 15，spec §4.6/D2）：同引用 no-op 零快照（未知边/空
   * patch——kernel updateEdgeData 契约）；否则恰一张快照。只读姿态不拦程序化面
   * （repo 纪律：只读只拦用户手势），边数据外部写入面 v1 不开放（applyExternal
   * 不变——宿主经本方法走用户手势快照）。 */
  setEdgeData(edgeId: string, patch: Readonly<Record<string, unknown>>): boolean {
    const next = updateEdgeData(this.host.view(), edgeId, patch);
    if (next === this.host.view()) return false;
    this.host.mutate(next);
    return true;
  }

  /** 折叠 toggle（票 26）：content 档无折叠档=no-op 零快照 false；未知节点同 false。 */
  toggleNodeCollapsed(nodeId: string): boolean {
    const node = this.host.view().nodes.find((n) => n.id === nodeId);
    if (node !== undefined && nodeChrome(this.host.source(), node) === 'content') return false;
    const next = toggleNodeCollapse(this.host.view(), nodeId);
    if (next === this.host.view()) return false;
    this.host.mutate(next);
    return true;
  }
}
