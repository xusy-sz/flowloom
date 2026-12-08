/** 边选中内核件（票 13，自 selection.ts 抽出守 400 行红线）：边集修剪/图序投影、
 * 混合 Delete 的节点+边一张图改写（锁面冻结边过滤复用票 36 单源）、宿主
 * selectEdge 的状态迁移、边路径命中（复用 reroute 票 11 的单一几何源）。纯函数，
 * 零 DOM/Svelte——选区机（selection.ts）与 controller 门面共读本模块。
 *
 * 语义口径：边选中=交互态不是图数据（不进 graph/undo/semanticHash）；点边=替换
 * 选中、增选键=在节点选区旁增减边（共存）；框选仍只选节点。 */
import type {
  CanvasEdge,
  CanvasGraphState,
  CanvasNode,
  CanvasSubgraph,
  CanvasViewport,
  EdgeShape,
} from './types';
import type { NodeRegistry } from './registry';
import type { LinkWorld } from './link';
import type { NodeLocks } from './locks';
import type { SelectionMachineResult, SelectionMachineState } from './selection';
import type { Point } from './viewport';
import { deletableIds, isEdgeFrozen } from './locks';
import { removeNodes } from './graph';
import { portPositions } from './hittest';
import { hitTestEdgePath } from './reroute';

/** 空边集常量（缺省读面单点；调用方只读不改写）。 */
const EMPTY_EDGES: ReadonlySet<string> = new Set<string>();

/** 选区 id 集→边对象投影（票 13，`selectedNodes` 的边侧姊妹）：图序保形（与点
 * 选次序无关）、边对象同引用（图不可变值语义——store 面去抖依据）；空集空数组。 */
export function selectedEdges(
  graph: CanvasGraphState,
  selected: ReadonlySet<string>,
): CanvasEdge[] {
  return selected.size === 0 ? [] : graph.edges.filter((edge) => selected.has(edge.id));
}

/** 修剪消失的边（回退/重做/外部摄入/切容器后的选区恒 ⊆ 图边集）；全存活返回
 * 原集引用（no-op 同引用契约），空集直通。 */
export function pruneSelectedEdges(
  graph: CanvasGraphState,
  selected: ReadonlySet<string>,
): ReadonlySet<string> {
  return aliveIds(graph.edges, selected);
}

/** 选区修剪整单（票 13 起节点+边双集；pruneSelection 的实现体——selection.ts 只留
 * 导出壳）：双集各自剔死 id、终止在途手势；双集与手势皆无变化返回原 state 引用。 */
export function pruneSelectionState(
  state: SelectionMachineState,
  graph: CanvasGraphState,
): SelectionMachineState {
  const alive = [...state.selected].filter((id) => graph.nodes.some((node) => node.id === id));
  const selected = alive.length === state.selected.size ? state.selected : new Set<string>(alive);
  const prevEdges = state.edges ?? EMPTY_EDGES;
  const edges = pruneSelectedEdges(graph, prevEdges);
  if (selected === state.selected && edges === prevEdges && state.gesture.kind === 'idle') {
    return state;
  }
  return { selected, edges, gesture: { kind: 'idle' } };
}

/** Delete 过滤面·边侧（`deletableIds` 的边侧姊妹）：锁定节点身上的边整条冻结
 * （删冻结边=改锁定节点的关系），冻结者滤出；无锁原引用直通（零行为变化）。 */
export function deletableEdgeIds(
  locks: NodeLocks | undefined,
  graph: Pick<CanvasGraphState, 'nodes' | 'edges'>,
  ids: ReadonlySet<string>,
): ReadonlySet<string> {
  if (locks === undefined || ids.size === 0) return ids;
  const doomed = new Set(ids);
  for (const edge of graph.edges) {
    if (ids.has(edge.id) && isEdgeFrozen(locks, graph, edge)) doomed.delete(edge.id);
  }
  return doomed;
}

/** 混合选区删除（票 13 的 Delete 内核单点）：节点经 deletableIds 过滤、边经冻结
 * 过滤，一张不可变图改写落账；无实际删除（空集/全锁/陈旧 id）=undefined 零变化。
 * 返回结果含修剪后的存活选中集（级联删掉的边从边选中集剔除——选区恒 ⊆ 图）。 */
export interface SelectionDeletion {
  graph: CanvasGraphState;
  selected: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

export function deleteSelectionObjects(
  locks: NodeLocks | undefined,
  graph: CanvasGraphState,
  nodes: ReadonlySet<string>,
  edges: ReadonlySet<string>,
): SelectionDeletion | undefined {
  if (nodes.size === 0 && edges.size === 0) return undefined;
  const doomedNodes = deletableIds(locks, graph, nodes);
  const doomedEdges = deletableEdgeIds(locks, graph, edges);
  let next = graph;
  if (doomedEdges.size > 0) {
    const kept = graph.edges.filter((edge) => !doomedEdges.has(edge.id));
    if (kept.length !== graph.edges.length) next = { ...graph, edges: kept };
  }
  if (doomedNodes.size > 0) next = removeNodes(next, doomedNodes);
  if (next === graph) return undefined;
  return {
    graph: next,
    selected: aliveIds(next.nodes, nodes),
    edges: aliveIds(next.edges, edges),
  };
}

/** 宿主 selectEdge 的状态迁移（票 13）：未知边/无变化=undefined（门面据此零通知）；
 * additive=边集切换且保留节点选区（共存），否则=边替换整选区（节点清空）。
 * 选区是交互态——不产图效果零快照，手势一并落 idle（程序化选中不悬在拖动中）。 */
export function selectEdgeSelection(
  state: SelectionMachineState,
  graph: CanvasGraphState,
  edgeId: string,
  additive = false,
): SelectionMachineState | undefined {
  if (!graph.edges.some((edge) => edge.id === edgeId)) return undefined;
  const current = state.edges ?? EMPTY_EDGES;
  if (additive) {
    const edges = new Set(current);
    if (edges.has(edgeId)) edges.delete(edgeId);
    else edges.add(edgeId);
    return { selected: state.selected, edges, gesture: { kind: 'idle' } };
  }
  if (isSingleEdgeSelection(state, current, edgeId)) return undefined;
  return { selected: new Set(), edges: new Set([edgeId]), gesture: { kind: 'idle' } };
}

/** 边路径命中（票 13）：复用 reroute 票 11 的边路径命中几何（同形状解析/同容差/
 * 同层叠序）——选区机世界是 LinkWorld 的结构子集，直喂零适配。可选中面=两端端口
 * 在词表/子图合成口里可解析的边：未注册型的中心回退路径（portAnchor 的旧数据
 * 兜底面）不参与边选中——那是退化渲染不是可点对象，也让既有选区机的「节点间
 * 空白带」保持空白（既有 node-selection 测试零改动）。 */
export interface EdgeSelectWorld {
  graph: CanvasGraphState;
  viewport: CanvasViewport;
  registry: NodeRegistry;
  subgraphs?: readonly CanvasSubgraph[];
  locks?: NodeLocks;
  edgeShape?: EdgeShape;
}

export function hitTestSelectableEdge(world: EdgeSelectWorld, screen: Point): string | undefined {
  const hit = hitTestEdgePath(world.viewport, world as LinkWorld, screen);
  if (hit === undefined) return undefined;
  return edgeSelectable(world, hit.edgeId) ? hit.edgeId : undefined;
}

/** 边两端端口可解析判定（可选中面单点）：from=output 侧、to=input 侧且在端点
 * 节点的 portPositions 里存在；端点缺位/未注册型端口=false。 */
function edgeSelectable(world: EdgeSelectWorld, edgeId: string): boolean {
  const edge = world.graph.edges.find((candidate) => candidate.id === edgeId);
  if (edge === undefined) return false;
  const from = world.graph.nodes.find((node) => node.id === edge.from.nodeId);
  const to = world.graph.nodes.find((node) => node.id === edge.to.nodeId);
  return (
    hasPort(world, from, edge.from.portId, 'output') && hasPort(world, to, edge.to.portId, 'input')
  );
}

function hasPort(
  world: EdgeSelectWorld,
  node: CanvasNode | undefined,
  portId: string,
  side: 'input' | 'output',
): boolean {
  return (
    node !== undefined &&
    portPositions(world, node).some((port) => port.portId === portId && port.side === side)
  );
}

/** Escape 清选区（票 13 双集；实现体住本模块兼合 selection.ts 行数）：空闲且双空
 * =undefined（no-op）；否则清空态+commit 信号（拖动半程仍 commit——快照队列 current
 * 停在拖前，不 commit 会让下一次 undo 跳档）。 */
export function escapeSelection(
  state: SelectionMachineState,
): { state: SelectionMachineState; commit: boolean } | undefined {
  if (
    state.gesture.kind === 'idle' &&
    state.selected.size === 0 &&
    (state.edges?.size ?? 0) === 0
  ) {
    return undefined;
  }
  return {
    state: { selected: new Set<string>(), edges: EMPTY_EDGES, gesture: { kind: 'idle' } },
    commit: state.gesture.kind === 'drag',
  };
}

/** Escape 事件整单（票 13；selection.ts keyDown 单点委托——复杂度/行数收口）：
 * 无变化返回原 state/graph 引用 + 不 commit；清空态携拖动半程 commit 信号。 */
export function escapeResult(
  state: SelectionMachineState,
  graph: CanvasGraphState,
): SelectionMachineResult {
  const escaped = escapeSelection(state);
  if (escaped === undefined) return { state, graph, commit: false };
  return { state: escaped.state, graph, commit: escaped.commit, guides: [] };
}

/** Delete 事件整单（票 13；selection.ts keyDown 单点委托）：节点+边混合删除一张
 * 图、恰一张 commit；空选区/全锁/全陈旧=原引用 no-op。 */
export function deleteSelectionResult(
  state: SelectionMachineState,
  graph: CanvasGraphState,
  locks: NodeLocks | undefined,
): SelectionMachineResult {
  if (state.selected.size === 0 && (state.edges?.size ?? 0) === 0) {
    return { state, graph, commit: false };
  }
  const deletion = deleteSelectionObjects(locks, graph, state.selected, state.edges ?? EMPTY_EDGES);
  if (deletion === undefined) return { state, graph, commit: false };
  return {
    state: { selected: deletion.selected, edges: deletion.edges, gesture: { kind: 'idle' } },
    graph: deletion.graph,
    commit: true,
  };
}

/** 替换语义已成立（唯一选中边正是目标、无节点选中、手势空闲）——零变化。 */
function isSingleEdgeSelection(
  state: SelectionMachineState,
  current: ReadonlySet<string>,
  edgeId: string,
): boolean {
  return (
    state.gesture.kind === 'idle' &&
    state.selected.size === 0 &&
    current.size === 1 &&
    current.has(edgeId)
  );
}

/** id 集按存活项投影：全存活返回原集引用（no-op 同引用契约）、否则新建。 */
function aliveIds<T extends { id: string }>(
  items: readonly T[],
  ids: ReadonlySet<string>,
): ReadonlySet<string> {
  if (ids.size === 0) return ids;
  const alive = new Set<string>();
  for (const item of items) if (ids.has(item.id)) alive.add(item.id);
  return alive.size === ids.size ? ids : alive;
}
