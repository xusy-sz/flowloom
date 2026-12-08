/** 边悬停渲染层内部缝（票 13）：pointer-move 时用内核命中算 hoveredEdge（节点/
 * 端口优先让位——节点是上层对象，命中节点即不悬停边；边路径命中复用 reroute 几何
 * 与可选中面），供 CanvasLinks 落 data-fl-edge-hover。不是 SVG DOM 事件（连线层
 * pointer-events:none），也不进图/undo/选区态——纯呈现旁挂。 */
import type { CanvasGraphState, CanvasViewport, EdgeShape } from '../kernel/index';
import { hitTestNode, hitTestSelectableEdge } from '../kernel/index';
import type { CanvasController } from './controller';
import { pointerGestureActive } from './canvas-gesture';

export interface EdgeHoverDeps {
  controller: CanvasController;
  graph(): CanvasGraphState;
  viewport(): CanvasViewport;
  edgeShape(): EdgeShape | undefined;
}

export interface EdgeHoverView {
  readonly edgeId: string | undefined;
  /** pointer-move 画布本地屏幕坐标（归一化事件同源）。 */
  move(x: number, y: number): void;
  /** 指针整离画布（pointerleave 收口）。 */
  clear(): void;
}

export function createEdgeHover(
  controller: CanvasController,
  graph: () => CanvasGraphState,
  viewport: () => CanvasViewport,
  edgeShape: () => EdgeShape | undefined,
): EdgeHoverView {
  const deps: EdgeHoverDeps = { controller, graph, viewport, edgeShape };
  let hovered = $state<string | undefined>();
  return {
    get edgeId() {
      return hovered;
    },
    move(x: number, y: number) {
      hovered = hitEdge(deps, x, y);
    },
    clear() {
      hovered = undefined;
    },
  };
}

/** 悬停命中（手势在途/节点占位=无；否则可选中边路径）。 */
function hitEdge(deps: EdgeHoverDeps, x: number, y: number): string | undefined {
  if (pointerGestureActive(deps.controller)) return undefined;
  const graph = deps.graph();
  const viewport = deps.viewport();
  const source = { registry: deps.controller.registry, subgraphs: graph.subgraphs };
  if (hitTestNode(viewport, source, graph.nodes, { x, y }) !== undefined) return undefined;
  return hitTestSelectableEdge(
    { graph, viewport, ...source, edgeShape: deps.edgeShape() },
    { x, y },
  );
}
