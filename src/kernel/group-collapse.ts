/** 分组折叠（票 10）：组框两相位——展开=成员包围盒下的普通组框，折叠=固定尺寸
 * 「文件夹卡片」（expandedBounds 存折叠前展开框）。折叠/展开是纯布局关注点：组记录
 * 成员籍、节点、边全不动，三字段只住 UI 格式布局半边（layout.groups），semanticHash
 * 恒不含（serialize.ts 的语义投影本就无组）。固定尺寸常量导出——宿主 CSS 可调视觉，
 * 命中/几何以常量为准（spec §4.3）。no-op 同引用契约：未知组/重复相位返回原图引用
 * （门面据此零快照零订阅）。另提供折叠交互面：成员命中剔除集与展开框平移（整组拖动
 * 联动，票 10 票内裁定）。 */
import type { Bounds, Point } from './viewport';
import type { CanvasEdge, CanvasGraphState, CanvasGroup, CanvasNode } from './types';
import { boundsToRect, isValidBounds, rectToBounds } from './geometry';

/** 折叠态组框固定宽（图坐标 px——spec §4.3 建议值；宿主 CSS 只改视觉不改几何）。 */
export const GROUP_COLLAPSED_WIDTH = 220;
/** 折叠态组框固定高（图坐标 px；同时是「组头」高度——双击同义折叠钮）。 */
export const GROUP_COLLAPSED_HEIGHT = 64;

/** 组框当前矩形→图坐标 Bounds（展开框记录形）。 */
function boundsOf(group: CanvasGroup): Bounds {
  return rectToBounds(group);
}

function groupOf(
  graph: Pick<CanvasGraphState, 'groups'>,
  groupId: string,
): CanvasGroup | undefined {
  return graph.groups.find((group) => group.id === groupId);
}

/** 折叠：当前组框存入 expandedBounds、组框压成固定常量盒（x/y 不动——左上角锚定，
 * 卡片落位=展开框原位）。未知组/已折叠=同引用 no-op。 */
export function collapseGroup(graph: CanvasGraphState, groupId: string): CanvasGraphState {
  const group = groupOf(graph, groupId);
  if (group === undefined || group.collapsed === true) return graph;
  const collapsed: CanvasGroup = {
    ...group,
    collapsed: true,
    expandedBounds: boundsOf(group),
    width: GROUP_COLLAPSED_WIDTH,
    height: GROUP_COLLAPSED_HEIGHT,
  };
  return { ...graph, groups: graph.groups.map((g) => (g.id === groupId ? collapsed : g)) };
}

/** 展开：expandedBounds 原样复原并摘除三折叠字段；非法/缺失 bounds 退化为保留当前
 * 组框（不炸）。未知组/未折叠=同引用 no-op。 */
export function expandGroup(graph: CanvasGraphState, groupId: string): CanvasGraphState {
  const group = groupOf(graph, groupId);
  if (group === undefined || group.collapsed !== true) return graph;
  const base: CanvasGroup = { ...group };
  delete base.collapsed;
  delete base.expandedBounds;
  delete base.collapseShifts;
  const bounds = group.expandedBounds;
  const restored: CanvasGroup = isValidBounds(bounds) ? { ...base, ...boundsToRect(bounds) } : base;
  return { ...graph, groups: graph.groups.map((g) => (g.id === groupId ? restored : g)) };
}

/** 折叠/展开 toggle（门面 toggleGroupCollapsed 的图效果）：未知组同引用 no-op。 */
export function toggleGroupCollapse(graph: CanvasGraphState, groupId: string): CanvasGraphState {
  const group = groupOf(graph, groupId);
  if (group === undefined) return graph;
  return group.collapsed === true ? expandGroup(graph, groupId) : collapseGroup(graph, groupId);
}

/** 折叠组成员 id 集（节点/边命中与挂载过滤共用单源；无折叠组=空集）。 */
export function collapsedMemberIds(groups: readonly CanvasGroup[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const group of groups) {
    if (group.collapsed !== true) continue;
    for (const id of group.memberIds) ids.add(id);
  }
  return ids;
}

/** 挂载/命中可见节点（显式名单版——渲染层吃剔除后名单再过滤）：折叠组成员剔除；
 * 无折叠组返回原数组引用（零成本）。 */
export function withoutCollapsedMembers(
  nodes: readonly CanvasNode[],
  groups: readonly CanvasGroup[],
): readonly CanvasNode[] {
  const hidden = collapsedMemberIds(groups);
  if (hidden.size === 0) return nodes;
  return nodes.filter((node) => !hidden.has(node.id));
}

/** 命中/挂载可见节点：折叠组成员剔除（无折叠组返回原数组引用——零成本）。 */
export function hittableNodes(graph: CanvasGraphState): readonly CanvasNode[] {
  return withoutCollapsedMembers(graph.nodes, graph.groups);
}

/** 命中/挂载可见边（票 21 修正票 10 旧口径）：只隐藏**两端同属同一折叠组**的内部边；
 * 一端在组内、另一端在组外的跨组边保留（两个不同折叠组之间也保留）。跨组边组内端
 * 的锚点由 `collapsedEdgeAnchor` 投到折叠卡片边缘。 */
export function hittableEdges(graph: CanvasGraphState): readonly CanvasEdge[] {
  if (!graph.groups.some((group) => group.collapsed === true)) return graph.edges;
  return graph.edges.filter((edge) => !isInternalCollapsedEdge(edge, graph.groups));
}

/** 节点所属折叠组（无=undefined；内部边判定与卡片锚点共用单源）。 */
export function collapsedGroupOfMember(
  groups: readonly CanvasGroup[],
  nodeId: string,
): CanvasGroup | undefined {
  return groups.find((group) => group.collapsed === true && group.memberIds.includes(nodeId));
}

/** 折叠内部边：两端同属一个折叠组才隐藏（跨组/组外/两折叠组之间均保留）。 */
export function isInternalCollapsedEdge(edge: CanvasEdge, groups: readonly CanvasGroup[]): boolean {
  const group = collapsedGroupOfMember(groups, edge.from.nodeId);
  return group !== undefined && group.memberIds.includes(edge.to.nodeId);
}

/** 折叠端锚点（票 21）：端点节点属于折叠组时，返回卡片矩形上离 toward 最近的边界点；
 * 不属于折叠组=undefined（调用方保留原端口锚点）。toward 落在卡片内时投影到最近边。 */
export function collapsedEdgeAnchor(
  groups: readonly CanvasGroup[],
  nodeId: string,
  toward: Point,
): Point | undefined {
  const group = collapsedGroupOfMember(groups, nodeId);
  return group === undefined ? undefined : nearestPointOnRect(group, toward);
}

/** 矩形最近边界点（外点=钳制到矩形；内点=四向最近边，平手按左/右/上/下稳定序）。 */
function nearestPointOnRect(
  rect: Pick<CanvasGroup, 'x' | 'y' | 'width' | 'height'>,
  point: Point,
): Point {
  const x = Math.max(rect.x, Math.min(point.x, rect.x + rect.width));
  const y = Math.max(rect.y, Math.min(point.y, rect.y + rect.height));
  if (x !== point.x || y !== point.y) return { x, y };
  const left = point.x - rect.x;
  const right = rect.x + rect.width - point.x;
  const top = point.y - rect.y;
  const bottom = rect.y + rect.height - point.y;
  const min = Math.min(left, right, top, bottom);
  if (min === left) return { x: rect.x, y: point.y };
  if (min === right) return { x: rect.x + rect.width, y: point.y };
  if (min === top) return { x: point.x, y: rect.y };
  return { x: point.x, y: rect.y + rect.height };
}

/** 展开框随整组拖动平移（graph.ts 整组拖动与 duplicate 副本共用；无展开框=同引用）。 */
export function shiftExpandedBounds(group: CanvasGroup, dx: number, dy: number): CanvasGroup {
  const bounds = group.expandedBounds;
  if (bounds === undefined || (dx === 0 && dy === 0)) return group;
  return {
    ...group,
    expandedBounds: {
      minX: bounds.minX + dx,
      minY: bounds.minY + dy,
      maxX: bounds.maxX + dx,
      maxY: bounds.maxY + dy,
    },
  };
}
