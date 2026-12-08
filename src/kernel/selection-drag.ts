/** 选区拖动帧的吸附落图（票 08，自 selection.ts 抽出守 400 行红线）：先扣除上一帧
 * 已并入的吸附修正得到原始拖距，再求新修正；Alt/未开吸附=修正归零（松开后下帧
 * 恢复）。图位移=原始拖距+修正差，写图前并入——选区机仍是唯一拖动手势写面，
 * 快照仍归松手一张。纯函数零 DOM/零 Svelte；对 selection 只做 type-only 导入
 * （运行时无环）。 */
import { nodeRect } from './geometry';
import { moveNodes } from './graph';
import { computeSnap, type SnapGuide, type SnapRect } from './snap';
import type { Point } from './viewport';
import type { CanvasGraphState } from './types';
import type {
  SelectionGesture,
  SelectionMachineResult,
  SelectionMachineState,
  SelectionWorld,
} from './selection';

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
  const snapped =
    arena === undefined
      ? undefined
      : computeSnap({
          moving: movedRects(world, world.graph, gesture.ids, { x: rawDx, y: rawDy }),
          candidates: arena.candidates,
          scale: world.viewport.scale,
          options: arena.options,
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
