/** 历史 diff 累计（票 05，spec §4.7 的纯比较内核）：`describe-change.ts` 的分类
 * 计数半边——全容器（根+各子图记录）节点/边/组/子图名逐类对账。独立成模块守
 * 400 行红线（change-diff 只产计数槽，descriptor 判别联合归 describe-change）；
 * 货真价实的纯函数、零状态，`diffGraph` 每次调用新建计数槽。 */
import type {
  CanvasEdge,
  CanvasGraphState,
  CanvasGroup,
  CanvasNode,
  CanvasSubgraph,
} from './types';
import { TITLE_DATA_KEY, samePortRef } from './graph';
import { dataEquals } from './data-equal';

/** 累计槽（逐类别计数；typeIds/groupIds 由增删名单派生）。 */
export interface DiffTally {
  readonly addedNodes: CanvasNode[];
  readonly removedNodes: CanvasNode[];
  connects: number;
  disconnects: number;
  moved: number;
  resized: number;
  renamed: number;
  data: number;
  collapsed: number;
  folded: number;
  readonly groupIds: Set<string>;
}

/** 对比两图状态，累计各类变化件数（根+子图全深度——id 全局唯一扁平无歧义）。 */
export function diffGraph(before: CanvasGraphState, after: CanvasGraphState): DiffTally {
  const tally = createTally();
  const beforeNodes = collectNodes(before);
  const afterNodes = collectNodes(after);
  tallyNodes(beforeNodes, afterNodes, tally);
  tallyEdges(collectEdges(before), collectEdges(after), tally);
  tallyGroups(collectGroups(before), collectGroups(after), new Set(afterNodes.keys()), tally);
  tallySubgraphs(collectSubgraphs(before), collectSubgraphs(after), tally);
  return tally;
}

function createTally(): DiffTally {
  return {
    addedNodes: [],
    removedNodes: [],
    connects: 0,
    disconnects: 0,
    moved: 0,
    resized: 0,
    renamed: 0,
    data: 0,
    collapsed: 0,
    folded: 0,
    groupIds: new Set<string>(),
  };
}

/** 全容器节点表（id 全局唯一——根+子图记录扁平无歧义）。 */
function collectNodes(graph: CanvasGraphState): Map<string, CanvasNode> {
  const map = new Map<string, CanvasNode>();
  for (const node of graph.nodes) map.set(node.id, node);
  for (const sub of graph.subgraphs) {
    for (const node of sub.nodes) map.set(node.id, node);
  }
  return map;
}

/** 全容器边表。 */
function collectEdges(graph: CanvasGraphState): Map<string, CanvasEdge> {
  const map = new Map<string, CanvasEdge>();
  for (const edge of graph.edges) map.set(edge.id, edge);
  for (const sub of graph.subgraphs) {
    for (const edge of sub.edges) map.set(edge.id, edge);
  }
  return map;
}

/** 全容器组表（组 id 全局唯一——组集不入语义但仍是快照内容）。 */
function collectGroups(graph: CanvasGraphState): Map<string, CanvasGroup> {
  const map = new Map<string, CanvasGroup>();
  for (const group of graph.groups) map.set(group.id, group);
  for (const sub of graph.subgraphs) {
    for (const group of sub.groups) map.set(group.id, group);
  }
  return map;
}

function collectSubgraphs(graph: CanvasGraphState): Map<string, CanvasSubgraph> {
  return new Map(graph.subgraphs.map((sub) => [sub.id, sub]));
}

function tallyNodes(
  before: Map<string, CanvasNode>,
  after: Map<string, CanvasNode>,
  tally: DiffTally,
): void {
  for (const [id, node] of after) {
    if (!before.has(id)) tally.addedNodes.push(node);
  }
  for (const [id, node] of before) {
    const next = after.get(id);
    if (next === undefined) tally.removedNodes.push(node);
    else tallyNodeDelta(node, next, tally);
  }
}

/** 既有节点单差：坐标/尺寸/折叠态/载荷（标题单改归 rename）。 */
function tallyNodeDelta(node: CanvasNode, next: CanvasNode, tally: DiffTally): void {
  if (node.x !== next.x || node.y !== next.y) tally.moved += 1;
  if (node.width !== next.width || node.height !== next.height) tally.resized += 1;
  tallyCollapse(node, next, tally);
  classifyNodeData(node, next, tally);
}

function tallyCollapse(node: CanvasNode, next: CanvasNode, tally: DiffTally): void {
  const was = node.collapsed === true;
  const now = next.collapsed === true;
  if (was === now) return;
  tally.collapsed += 1;
  if (now) tally.folded += 1;
}

/** 载荷单差：类型变化=数据面；仅自定义标题键变=改名，其余=数据。 */
function classifyNodeData(node: CanvasNode, next: CanvasNode, tally: DiffTally): void {
  if (node.typeId !== next.typeId) {
    tally.data += 1;
    return;
  }
  if (dataEquals(node.data, next.data)) return;
  if (titleOnlyChange(node.data, next.data)) tally.renamed += 1;
  else tally.data += 1;
}

/** 两 data 的差异键集是否恰为自定义标题键（空差异不算——调用方先判不同）。 */
function titleOnlyChange(before: Record<string, unknown>, after: Record<string, unknown>): boolean {
  let renamed = false;
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (dataEquals(before[key], after[key])) continue;
    if (key !== TITLE_DATA_KEY) return false;
    renamed = true;
  }
  return renamed;
}

function tallyEdges(
  before: Map<string, CanvasEdge>,
  after: Map<string, CanvasEdge>,
  tally: DiffTally,
): void {
  for (const id of after.keys()) {
    if (!before.has(id)) tally.connects += 1;
  }
  for (const [id, edge] of before) {
    const next = after.get(id);
    if (next === undefined) tally.disconnects += 1;
    else tallyEdgeDelta(edge, next, tally);
  }
}

/** 既有边单差：端点重挂=连接变化（改连语义）；中继点=move；data 键（票 15）=data。 */
function tallyEdgeDelta(edge: CanvasEdge, next: CanvasEdge, tally: DiffTally): void {
  if (!samePortRef(edge.from, next.from) || !samePortRef(edge.to, next.to)) {
    tally.connects += 1;
    return;
  }
  if (!dataEquals(edge.reroutes ?? [], next.reroutes ?? [])) tally.moved += 1;
  if (!dataEquals(edge.data, next.data)) tally.data += 1;
}

function tallyGroups(
  before: Map<string, CanvasGroup>,
  after: Map<string, CanvasGroup>,
  afterNodeIds: ReadonlySet<string>,
  tally: DiffTally,
): void {
  for (const [id] of after) {
    if (!before.has(id)) tally.groupIds.add(id);
  }
  for (const [id, group] of before) {
    const next = after.get(id);
    if (next === undefined) tallyRemovedGroup(group, afterNodeIds, tally);
    else tallyGroupDelta(group, next, afterNodeIds, tally);
  }
}

/** 删组：成员全随节点删除=组消散（因果修剪），仍有成员存活=显式解组。 */
function tallyRemovedGroup(
  group: CanvasGroup,
  afterNodeIds: ReadonlySet<string>,
  tally: DiffTally,
): void {
  if (group.memberIds.some((id) => afterNodeIds.has(id))) tally.groupIds.add(group.id);
}

function tallyGroupDelta(
  group: CanvasGroup,
  next: CanvasGroup,
  afterNodeIds: ReadonlySet<string>,
  tally: DiffTally,
): void {
  // 折叠相位变化（票 10 复核 P0）：组框压成固定卡片盒是折叠动作本身，不升级为
  // resize/move——否则裸折叠会报 mixed(resize)、展开同样 mixed，历史标签失真。
  // 折叠态的组被整体拖动（相位不变）仍照常计 move。
  if ((group.collapsed === true) !== (next.collapsed === true)) {
    tally.collapsed += 1;
    if (next.collapsed === true) tally.folded += 1;
    return;
  }
  if (group.x !== next.x || group.y !== next.y) tally.moved += 1;
  if (group.width !== next.width || group.height !== next.height) tally.resized += 1;
  if (membershipChanged(group, next, afterNodeIds)) tally.groupIds.add(group.id);
}

/** 成员籍集合变化（顺序无关）：新增成员恒算；移除成员仅当节点仍存活才算分组编辑。 */
function membershipChanged(
  before: CanvasGroup,
  after: CanvasGroup,
  afterNodeIds: ReadonlySet<string>,
): boolean {
  const oldMembers = new Set(before.memberIds);
  const newMembers = new Set(after.memberIds);
  for (const id of newMembers) {
    if (!oldMembers.has(id)) return true;
  }
  for (const id of oldMembers) {
    if (!newMembers.has(id) && afterNodeIds.has(id)) return true;
  }
  return false;
}

/** 子图记录单差：改名=rename；边界口表变化=data；记录增删由容器内对象差分承接。 */
function tallySubgraphs(
  before: Map<string, CanvasSubgraph>,
  after: Map<string, CanvasSubgraph>,
  tally: DiffTally,
): void {
  for (const [id, sub] of after) {
    const prev = before.get(id);
    if (prev === undefined) continue;
    if (prev.name !== sub.name) tally.renamed += 1;
    if (!dataEquals(prev.inputs, sub.inputs) || !dataEquals(prev.outputs, sub.outputs)) {
      tally.data += 1;
    }
  }
}
