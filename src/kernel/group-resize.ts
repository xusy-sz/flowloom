/** 组框缩放与成员归属结算（票 12，spec §4.4）：纯函数、零 DOM/零 Svelte。一次调用
 * 同值产出新组框 + 新成员籍（门面据此恰一张快照，undo 同时还原尺寸与归属）。
 *
 * 结算规则（按节点**中心**判定）：
 * - 中心在框内（四边闭区间——边界算内）且未归组的普通节点加入；
 * - 本组直接成员中心在框外的移出；
 * - 锁定节点不加入也不移出（锁=结构面策略，见 locks.ts——布局半边本应放行，但
 *   成员籍是「组」的结构归属，票 12 裁定与锁定同义地冻结）；
 * - 已有其它组的节点不被抢占（成员籍互斥，组记录是唯一归属源）；
 * - 子图容器内的组只结算**同一容器视图**内的节点：调用方传当前容器视图
 *   （containerViewAt），本函数不跨容器扫描。
 *
 * 坐标说明（票 12 明示）：成员籍以节点 id 表示，节点恒持**绝对图坐标**、组框也是
 * 绝对图坐标；所谓「加入者转相对坐标/移出者转完整坐标」在 v1 只是成员籍的加减，
 * 不存在坐标换算。连线、nodeStates（宿主旁挂）、素材身份与选区集均不经本函数改动。
 *
 * no-op 同引用契约：未知组、折叠组（缩放禁用）、非法 bounds、框与成员籍皆无变化
 * 时返回原图引用（门面据此零快照零订阅）。
 */
import type { Bounds } from './viewport';
import type { CanvasGraphState, CanvasGroup, CanvasNode } from './types';
import type { DefSource, Rect } from './geometry';
import { boundsToRect, nodeRect } from './geometry';
import { groupById } from './group';
import { isNodeLocked, type NodeLocks } from './locks';

/** 缩放请求（票 12）：新框+锁单一包传递（守 4 参数红线）。 */
export interface GroupResizeRequest {
  groupId: string;
  bounds: Bounds;
  locks?: NodeLocks;
}

/** 组框缩放结算（票 12）：request.bounds 为图坐标新框；返回新图或同引用 no-op。 */
export function resizeGroupToBounds(
  source: DefSource,
  graph: CanvasGraphState,
  request: GroupResizeRequest,
): CanvasGraphState {
  const group = groupById(graph, request.groupId);
  if (group === undefined || group.collapsed === true) return graph;
  const rect = normalizedRect(request.bounds);
  if (rect === undefined) return graph;
  const memberIds = settledMembers(source, graph, { group, rect, locks: request.locks });
  if (sameRect(group, rect) && sameIds(group.memberIds, memberIds)) return graph;
  return {
    ...graph,
    groups: graph.groups.map((g) => (g.id === request.groupId ? { ...g, ...rect, memberIds } : g)),
  };
}

/** bounds→正矩形（反向输入规范化；非有限数=undefined 拒收）。 */
function normalizedRect(bounds: Bounds): Rect | undefined {
  const values = [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY];
  if (!values.every(Number.isFinite)) return undefined;
  return boundsToRect({
    minX: Math.min(bounds.minX, bounds.maxX),
    minY: Math.min(bounds.minY, bounds.maxY),
    maxX: Math.max(bounds.minX, bounds.maxX),
    maxY: Math.max(bounds.minY, bounds.maxY),
  });
}

/** 结算输入（票 12）：组记录+目标框+锁单一包传递。 */
interface SettleRequest {
  group: CanvasGroup;
  rect: Rect;
  locks: NodeLocks | undefined;
}

/** 结算后的成员籍：旧成员保序（框内或锁定），新加入者按图序追加。
 * 旧成员缺节点（坏档）原样保留——缩放不负责修剪悬空 id。 */
function settledMembers(
  source: DefSource,
  graph: CanvasGraphState,
  request: SettleRequest,
): string[] {
  const { group, rect, locks } = request;
  const old = new Set(group.memberIds);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const kept = group.memberIds.filter((id) => {
    const node = byId.get(id);
    if (node === undefined) return true;
    return isNodeLocked(locks, node) || centerInside(source, node, rect);
  });
  const claimed = claimedIds(graph, group.id);
  const joined: string[] = [];
  for (const node of graph.nodes) {
    if (old.has(node.id) || claimed.has(node.id)) continue;
    if (isNodeLocked(locks, node) || !centerInside(source, node, rect)) continue;
    joined.push(node.id);
  }
  return [...kept, ...joined];
}

/** 其它组的成员 id 集（成员籍互斥：这些节点即使中心在框内也不被抢占）。 */
function claimedIds(
  graph: Pick<CanvasGraphState, 'groups'>,
  ownGroupId: string,
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const group of graph.groups) {
    if (group.id === ownGroupId) continue;
    for (const id of group.memberIds) ids.add(id);
  }
  return ids;
}

/** 节点中心是否落在框内（四边闭区间——票 12：边界算内）。 */
function centerInside(source: DefSource, node: CanvasNode, rect: Rect): boolean {
  const box = nodeRect(source, node);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return cx >= rect.x && cx <= rect.x + rect.width && cy >= rect.y && cy <= rect.y + rect.height;
}

/** 框几何同值判定（四字段全等）。 */
function sameRect(group: CanvasGroup, rect: Rect): boolean {
  return (
    group.x === rect.x &&
    group.y === rect.y &&
    group.width === rect.width &&
    group.height === rect.height
  );
}

/** 成员籍同序判定（结算构造保序：同集合即同数组）。 */
function sameIds(before: readonly string[], after: readonly string[]): boolean {
  return before.length === after.length && before.every((id, index) => id === after[index]);
}
