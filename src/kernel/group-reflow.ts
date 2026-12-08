/** 分组折叠让位（票 11）：折叠相位按压缩后的固定卡片盒重算同排/同列后继的位移，
 * 展开相位从压缩相位双轴反解。几何契约（spec §4.3）：
 * - **方向偏差（票 11 明示，不静默翻转）**：spec §4.3 字面写「折叠后同排右侧节点
 *   右移、下方节点下移」，但同一节又说「收起的空间真正被利用」——两句互相矛盾：
 *   组框从 400 压到 220 时，右侧邻居若**右移**反而远离压缩盒，空间没有被利用。
 *   本实现按「利用空间」的意图取**左移/上移**（向压缩卡片靠拢）：节点到展开框
 *   右/下缘的间距与到压缩盒右/下缘的间距相等。票面「右移/下移」描述的是展开方向
 *   的还原（reference 行为契约：折叠=后续内容自动靠近）。
 * - 压缩盒反而更大时 signed 位移为正（右移/下移避让，不遮挡邻居）。
 * - 同排/同列按 28px 容差判定（顶层坐标），只用压缩前的组框行/列带，不以整个展开框
 *   吞并其它行列；锁定外部节点不作候选并作同轴屏障（其后继也停）。
 * - 终点若与任一节点制造新重叠（原已重叠不算）则放弃该轴整段，另一轴仍可移动。
 * - 让位记录住 `CanvasGroup.collapseShifts`（布局半边、不进 semanticHash）：值是
 *   **折叠前位置锚点**而非原始位移——仅存位移无法区分「仍在折叠后位置」与「用户已
 *   手动移动」（Point 只有两数，不扩 schema 就需绝对锚点）；位移本身由两相位尺寸差
 *   反解。展开仅当节点仍在折叠后位置（原锚点 + 轴位移组合）才还原，手动移动保留
 *   新位置。
 * 本模块是纯内核函数：零 DOM/Svelte，节点尺寸走 DefSource 单源，no-op 同引用。 */
import type { DefSource, Rect } from './geometry';
import type { NodeLocks } from './locks';
import type { CanvasGraphState, CanvasGroup, CanvasNode } from './types';
import type { Point } from './viewport';
import {
  GROUP_COLLAPSED_HEIGHT,
  GROUP_COLLAPSED_WIDTH,
  collapseGroup,
  expandGroup,
} from './group-collapse';
import { nodeRect, rectToBounds, rectsIntersect } from './geometry';
import { isNodeLocked } from './locks';

/** 同排/同列容差（图坐标 px；票 11 spec §4.3——reference ROW_TOLERANCE 同值）。 */
export const GROUP_REFLOW_TOLERANCE = 28;

/** 位置相等判定容差（浮点加减的量化误差——实际位置不量化）。 */
const POSITION_EPSILON = 1e-6;

/** 折叠让位选项：节点尺寸查询源（命中/碰撞矩形）、结构锁单、容差覆盖。 */
export interface CollapseLayoutOptions {
  /** 派生尺寸查询源（nodeRect 单源——碰撞矩形与 28px 行带共用）。 */
  source: DefSource;
  /** 结构锁单（票 36）：锁定外部节点不被推动，并作同轴屏障。 */
  locks?: NodeLocks;
  /** 同排/同列容差（缺省 GROUP_REFLOW_TOLERANCE）。 */
  tolerance?: number;
}

/** 折叠/展开结果：movedIds=本次实际位移的节点（图节点顺序；零位移为空）。 */
export interface CollapseLayoutResult {
  graph: CanvasGraphState;
  movedIds: readonly string[];
}

type Axis = 'x' | 'y';

/** 两轴位移计划（压缩盒 − 展开盒：负=靠拢、正=避让；0=该轴无位移）。 */
interface ShiftPlan {
  movingX: ReadonlySet<string>;
  movingY: ReadonlySet<string>;
  deltaX: number;
  deltaY: number;
}

/** 碰撞求解上下文（目标矩形按当前轴集合重新投影——迭代清轴需可写集合）。 */
interface CollisionContext {
  source: DefSource;
  movingX: Set<string>;
  movingY: Set<string>;
  deltaX: number;
  deltaY: number;
}

/** 折叠/展开 toggle 的图效果：未知组同引用 no-op；已折叠走展开反解。`options` 的
 * 锁单/尺寸源只影响折叠候选与碰撞，展开只读锚点（组框尺寸差即可反解）。 */
export function collapseGroupLayout(
  graph: CanvasGraphState,
  groupId: string,
  options: CollapseLayoutOptions,
): CollapseLayoutResult {
  const group = graph.groups.find((g) => g.id === groupId);
  if (group === undefined) return { graph, movedIds: [] };
  return group.collapsed === true
    ? restoreGroupLayout(graph, group)
    : reflowGroupCollapse(graph, group, options);
}

/** 折叠相位：候选识别 → 碰撞清轴 → 位移与锚点 → 压卡片盒（节点/成员/边结构共享）。 */
function reflowGroupCollapse(
  graph: CanvasGraphState,
  group: CanvasGroup,
  options: CollapseLayoutOptions,
): CollapseLayoutResult {
  const tolerance = options.tolerance ?? GROUP_REFLOW_TOLERANCE;
  const deltaX = GROUP_COLLAPSED_WIDTH - group.width;
  const deltaY = GROUP_COLLAPSED_HEIGHT - group.height;
  const peers = graph.nodes.filter((node) => !group.memberIds.includes(node.id));
  const rowPeers = deltaX === 0 ? [] : peers.filter((node) => isSameRow(node, group, tolerance));
  const colPeers = deltaY === 0 ? [] : peers.filter((node) => isSameColumn(node, group, tolerance));
  const movingX = new Set(movingAxisIds(rowPeers, 'x', options.locks));
  const movingY = new Set(movingAxisIds(colPeers, 'y', options.locks));
  const plan = { movingX, movingY, deltaX, deltaY };
  resolveCollisions(graph.nodes, { ...plan, source: options.source });
  const shifted = shiftNodes(graph.nodes, plan);
  const collapsed = collapseGroup({ ...graph, nodes: shifted.nodes }, group.id);
  return {
    graph: withAnchors(collapsed, group.id, shifted.anchors),
    movedIds: shifted.movedIds,
  };
}

/** 同排后继：展开框右缘之外且顶层 y 与组框 y 差 ≤ 容差（票 11 行带）。 */
function isSameRow(node: CanvasNode, group: CanvasGroup, tolerance: number): boolean {
  return node.x >= group.x + group.width && Math.abs(node.y - group.y) <= tolerance;
}

/** 同列后继：展开框下缘之外且顶层 x 与组框 x 差 ≤ 容差（票 11 列带）。 */
function isSameColumn(node: CanvasNode, group: CanvasGroup, tolerance: number): boolean {
  return node.y >= group.y + group.height && Math.abs(node.x - group.x) <= tolerance;
}

/** 锁定屏障同轴取最小坐标：只有屏障之前的后继移动（锁定节点本身恒不入选）。
 * 锁定节点是「空间不足不强推」的锚点，屏障之后的同排段整体保留。 */
function movingAxisIds(
  peers: readonly CanvasNode[],
  axis: Axis,
  locks: NodeLocks | undefined,
): string[] {
  let barrier = Infinity;
  for (const node of peers) {
    if (isNodeLocked(locks, node)) barrier = Math.min(barrier, node[axis]);
  }
  return peers
    .filter((node) => !isNodeLocked(locks, node) && node[axis] < barrier)
    .map((node) => node.id);
}

/** 迭代清轴：任一被移动节点与其它节点制造新重叠（原已重叠不算）即整轴放弃；清掉一轴
 * 后按剩余轴重投影再查，直至稳定（两轴可能都放弃——折叠态仍成立）。 */
function resolveCollisions(nodes: readonly CanvasNode[], ctx: CollisionContext): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (!ctx.movingX.has(node.id) && !ctx.movingY.has(node.id)) continue;
      if (!createsOverlap(node, nodes, ctx)) continue;
      if (ctx.movingX.has(node.id)) {
        ctx.movingX.clear();
        changed = true;
      }
      if (ctx.movingY.has(node.id)) {
        ctx.movingY.clear();
        changed = true;
      }
    }
  }
}

/** 单节点新重叠判定：自身起点矩形与另一节点起点矩形原不重叠，但目标矩形相交。 */
function createsOverlap(
  node: CanvasNode,
  nodes: readonly CanvasNode[],
  ctx: CollisionContext,
): boolean {
  const before = nodeRect(ctx.source, node);
  const after = shiftedRect(node, ctx);
  for (const other of nodes) {
    if (other.id === node.id) continue;
    if (overlaps(before, nodeRect(ctx.source, other))) continue;
    if (overlaps(after, shiftedRect(other, ctx))) return true;
  }
  return false;
}

/** 目标矩形：按当前轴集合投影（另一轴可能已清——迭代重投影单点）。 */
function shiftedRect(node: CanvasNode, ctx: CollisionContext): Rect {
  const rect = nodeRect(ctx.source, node);
  return {
    ...rect,
    x: rect.x + (ctx.movingX.has(node.id) ? ctx.deltaX : 0),
    y: rect.y + (ctx.movingY.has(node.id) ? ctx.deltaY : 0),
  };
}

/** 矩形相交（票 13 复核 P1：几何单点=geometry.rectsIntersect 的 Bounds 闭区间
 * 口径——贴边也算相交，让位判定更保守，不给邻居留零间隙贴边）。 */
function overlaps(a: Rect, b: Rect): boolean {
  return rectsIntersect(rectToBounds(a), rectToBounds(b));
}

/** 位移落图：逐节点写目标坐标并记录折叠前锚点（图节点顺序= movedIds 顺序）。 */
function shiftNodes(
  nodes: readonly CanvasNode[],
  plan: ShiftPlan,
): { nodes: CanvasNode[]; anchors: Record<string, Point>; movedIds: string[] } {
  const anchors: Record<string, Point> = {};
  const movedIds: string[] = [];
  const next = nodes.map((node) => {
    const dx = plan.movingX.has(node.id) ? plan.deltaX : 0;
    const dy = plan.movingY.has(node.id) ? plan.deltaY : 0;
    if (dx === 0 && dy === 0) return node;
    anchors[node.id] = { x: node.x, y: node.y };
    movedIds.push(node.id);
    return { ...node, x: node.x + dx, y: node.y + dy };
  });
  return { nodes: next, anchors, movedIds };
}

/** 让位锚点落住布局半边（空表不落键——噪声规避同票 26/10）；组外字段全共享。 */
function withAnchors(
  graph: CanvasGraphState,
  groupId: string,
  anchors: Record<string, Point>,
): CanvasGraphState {
  if (Object.keys(anchors).length === 0) return graph;
  return {
    ...graph,
    groups: graph.groups.map((g) => (g.id === groupId ? { ...g, collapseShifts: anchors } : g)),
  };
}

/** 展开相位：先复原组框（expandGroup 摘三字段），再用原始两相位尺寸差反解各节点。
 * 组框损坏/缺 bounds 时 expandGroup 保留当前盒 ⇒ 位移差为 0 ⇒ 不还原任何节点。 */
function restoreGroupLayout(graph: CanvasGraphState, group: CanvasGroup): CollapseLayoutResult {
  const anchors = group.collapseShifts ?? {};
  const expanded = expandGroup(graph, group.id);
  const restored = expanded.groups.find((g) => g.id === group.id);
  const deltaX = GROUP_COLLAPSED_WIDTH - (restored?.width ?? GROUP_COLLAPSED_WIDTH);
  const deltaY = GROUP_COLLAPSED_HEIGHT - (restored?.height ?? GROUP_COLLAPSED_HEIGHT);
  const moves = restoredNodes(expanded.nodes, anchors, deltaX, deltaY);
  if (moves.ids.length === 0) return { graph: expanded, movedIds: [] };
  return { graph: { ...expanded, nodes: moves.nodes }, movedIds: moves.ids };
}

/** 逐节点反解：仍在折叠后位置（锚点 + 单轴/双轴位移组合）才回锚点；否则保留新位置
 * （用户折叠后手动移动）。movedIds 按图节点顺序。 */
function restoredNodes(
  nodes: readonly CanvasNode[],
  anchors: Record<string, Point>,
  deltaX: number,
  deltaY: number,
): { nodes: CanvasNode[]; ids: string[] } {
  const ids: string[] = [];
  const next = nodes.map((node) => {
    const origin = anchors[node.id];
    if (origin === undefined || !atCollapsedPhase(node, origin, deltaX, deltaY)) return node;
    ids.push(node.id);
    return { ...node, x: origin.x, y: origin.y };
  });
  return { nodes: next, ids };
}

/** 折叠后位置判定：原点 + x 轴 / y 轴 / 双轴位移任一组合相等即视为未手动移动。
 * 组合检查也覆盖「某轴被碰撞放弃」的稀疏记录（只有实际轴组合会命中）。 */
function atCollapsedPhase(
  node: CanvasNode,
  origin: Point,
  deltaX: number,
  deltaY: number,
): boolean {
  const xOnly = deltaX !== 0 && samePosition(node, origin.x + deltaX, origin.y);
  const yOnly = deltaY !== 0 && samePosition(node, origin.x, origin.y + deltaY);
  const both =
    deltaX !== 0 && deltaY !== 0 && samePosition(node, origin.x + deltaX, origin.y + deltaY);
  return xOnly || yOnly || both;
}

/** 位置相等（容差量化——实际坐标不量化）。 */
function samePosition(node: CanvasNode, x: number, y: number): boolean {
  return Math.abs(node.x - x) <= POSITION_EPSILON && Math.abs(node.y - y) <= POSITION_EPSILON;
}
