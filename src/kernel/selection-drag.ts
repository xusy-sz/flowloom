/** 选区拖动帧的吸附落图（票 08，自 selection.ts 抽出守 400 行红线）：先扣除上一帧
 * 已并入的吸附修正得到原始拖距，再求新修正；Alt/未开吸附=修正归零（松开后下帧
 * 恢复）。图位移=原始拖距+修正差，写图前并入——选区机仍是唯一拖动手势写面，
 * 快照仍归松手一张。纯函数零 DOM/零 Svelte；对 selection 只做 type-only 导入
 * （运行时无环）。
 * 票 09：整组拖动以候选场组框表里的组框为主吸附盒（成员内容并集只作对齐回落）；
 * 组框来自 arena（渲染层搬运），按原始拖距平移后喂 computeSnap——与成员同位移，
 * 不另立坐标系。 */
import { nodeRect, unionRect, type Rect } from './geometry';
import { moveNodes } from './graph';
import { computeSnap } from './snap';
import type { SnapArena, SnapGroupFrame, SnapGuide, SnapRect } from './snap';
import type { Point } from './viewport';
import { screenToGraph } from './viewport';
import type { CanvasGraphState } from './types';
import type { KernelInputEvent } from './types';
import { REROUTE_CLICK_THRESHOLD_PX } from './reroute';
import { EMPTY_EDGES } from './selection-utils';
import type {
  SelectionGesture,
  SelectionMachineResult,
  SelectionMachineState,
  SelectionWorld,
} from './selection';

/** Alt 复制起拖死区（屏幕 px，票 03 复核 P0）：与 reroute 点击/拖动消歧同值——
 * Alt 单击只选中、不克隆；指针越过 3px 才在按压点克隆并继续拖动。 */
const DUPLICATE_DRAG_THRESHOLD_PX = REROUTE_CLICK_THRESHOLD_PX;

/** 拖动帧参数（点+图位移增量+Alt——一包传递守 4 参数红线）。 */
export interface DragStep {
  point: Point;
  dx: number;
  dy: number;
  alt: boolean;
}

/** 零修正/空参考线的稳定引用（无吸附帧不分配）。 */
const ZERO_POINT: Point = { x: 0, y: 0 };
const EMPTY_GUIDES: readonly SnapGuide[] = [];

/** 拖动帧落图（票 08）：已并入修正先从位移扣除，再在新原始位置求吸附；未开吸附/
 * Alt 帧把修正归零（节点精确跟手），松开 Alt 后下一帧重新吸附。 */
export function dragMove(
  state: SelectionMachineState,
  world: SelectionWorld,
  gesture: Extract<SelectionGesture, { kind: 'drag' }>,
  step: DragStep,
): SelectionMachineResult {
  const applied = gesture.correction ?? ZERO_POINT;
  const rawDx = step.dx - applied.x;
  const rawDy = step.dy - applied.y;
  const arena = step.alt ? undefined : world.snap;
  const raw = { x: rawDx, y: rawDy };
  const moved = movedRects(world, world.graph, gesture.ids, raw);
  const snapped =
    arena === undefined
      ? undefined
      : computeSnap({
          moving: moved,
          candidates: arena.candidates,
          scale: world.viewport.scale,
          options: arena.options,
          groupFrame: movingFrame(arena, gesture.ids, moved, raw),
        });
  const correction = snapped === undefined ? ZERO_POINT : { x: snapped.dx, y: snapped.dy };
  const graph = moveNodes(
    world.graph,
    gesture.ids,
    step.dx + correction.x - applied.x,
    step.dy + correction.y - applied.y,
  );
  return {
    state: { ...state, gesture: { ...gesture, last: step.point, correction } },
    graph,
    commit: false,
    guides: snapped?.guides ?? EMPTY_GUIDES,
  };
}

/** Alt 待定越阈提升（票 03 复核 P0）：屏幕死区与 reroute 点击/拖动同值；越阈才在
 * 按压点克隆（计划零偏移）并把副本按**自按压点的总位移**带离——与「按下即克隆再
 * 逐帧拖」同形，只是推迟落账；未越阈/计划空=原引用 no-op（单击=纯选中，零图变零
 * 快照）。越阈帧同吃 world.snap（选区派发给待定手势也备候选场）。 */
export function moveDuplicatePending(
  state: SelectionMachineState,
  world: SelectionWorld,
  start: Point,
  event: Extract<KernelInputEvent, { type: 'pointer-move' }>,
): SelectionMachineResult {
  const graph = world.graph;
  if (world.readOnly) return { state, graph, commit: false };
  const dxScreen = event.x - start.x;
  const dyScreen = event.y - start.y;
  if (dxScreen * dxScreen + dyScreen * dyScreen <= DUPLICATE_DRAG_THRESHOLD_PX ** 2) {
    return { state, graph, commit: false };
  }
  const duplicate = world.duplicate;
  if (duplicate === undefined) return { state, graph, commit: false };
  const result = duplicate(graph, state.selected);
  if (result.newIds.size === 0) return { state, graph, commit: false };
  const last = screenToGraph(world.viewport, start);
  const point = screenToGraph(world.viewport, event);
  const gesture: Extract<SelectionGesture, { kind: 'drag' }> = {
    kind: 'drag',
    last,
    ids: result.newIds,
    duplicate: true,
  };
  return dragMove(
    { selected: result.newIds, edges: EMPTY_EDGES, gesture },
    { ...world, graph: result.graph },
    gesture,
    {
      point,
      dx: point.x - last.x,
      dy: point.y - last.y,
      alt: event.modifiers.includes('alt'),
    },
  );
}

/** 整组拖动的主吸附盒（票 09）：覆盖移动集的组框按原始拖距平移后取并集；组框外
 * 的散选节点仍按内容矩形并入（多选含整组=组框 ∪ 散选内容）。未覆盖任何整组或
 * 候选场无组框表=undefined（多选/单节点仍走内容并集，零变化）。 */
function movingFrame(
  arena: SnapArena,
  ids: ReadonlySet<string>,
  rects: readonly SnapRect[],
  delta: Point,
): Rect | undefined {
  const covered = (arena.groups ?? []).filter(
    (group) => group.memberIds.length > 0 && group.memberIds.every((id) => ids.has(id)),
  );
  if (covered.length === 0) return undefined;
  const members = new Set<string>();
  for (const group of covered) for (const id of group.memberIds) members.add(id);
  const boxes: Rect[] = covered.map((group) => frameAt(group, delta));
  for (const rect of rects) {
    if (rect.id === undefined || !members.has(rect.id)) boxes.push(rect);
  }
  return unionRect(boxes);
}

/** 组框按拖距平移（组框矩形与图内组记录同形）。 */
function frameAt(group: SnapGroupFrame, delta: Point): Rect {
  return { x: group.x + delta.x, y: group.y + delta.y, width: group.width, height: group.height };
}

/** 移动节点当前占位矩形（票 08）：按原始拖距平移（剔除已并入的吸附修正），
 * 多选/整组由 computeSnap 取并集——候选场已排除这些 id。 */
function movedRects(
  world: SelectionWorld,
  graph: CanvasGraphState,
  ids: ReadonlySet<string>,
  delta: Point,
): SnapRect[] {
  const source = { registry: world.registry, subgraphs: world.subgraphs };
  const rects: SnapRect[] = [];
  for (const node of graph.nodes) {
    if (!ids.has(node.id)) continue;
    const rect = nodeRect(source, node);
    rects.push({ id: node.id, ...rect, x: rect.x + delta.x, y: rect.y + delta.y });
  }
  return rects;
}
