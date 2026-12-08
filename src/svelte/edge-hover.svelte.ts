/** 边悬停渲染层内部缝（票 13）：画布根 pointermove 记画布本地屏幕点，内核命中算
 * hoveredEdge（节点/端口优先让位——节点是上层对象，命中节点即不悬停边；边路径
 * 命中复用 reroute 几何与可选中面），供 CanvasLinks 落 data-fl-edge-hover。不是
 * SVG DOM 事件（连线层 pointer-events:none），也不进图/undo/选区态——纯呈现旁挂。
 * 挂根监听/根重挂由 bind 的返回值收口（group-hover 先例）。 */
import type { CanvasGraphState, EdgeShape, Point } from '../kernel/index';
import { hitTestNode, hitTestSelectableEdge } from '../kernel/index';
import type { CanvasController } from './controller';
import { pointerGestureActive } from './canvas-gesture';
import { elementRect } from './input-normalize';

export interface EdgeHoverView {
  readonly edgeId: string | undefined;
}

export function createEdgeHover(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
  edgeShape: () => EdgeShape | undefined,
): EdgeHoverView {
  let hovered = $state<string | undefined>();

  function bind(): () => void {
    const el = root();
    if (el === undefined) return () => {};
    const onMove = (e: PointerEvent): void => {
      const rect = elementRect(el);
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      hovered = hitEdge(controller, edgeShape(), point);
    };
    const onLeave = (): void => {
      hovered = undefined;
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }

  $effect(() => bind());
  return {
    get edgeId() {
      return hovered;
    },
  };
}

/** 悬停命中（手势在途/节点占位=无；否则可选中边路径）。 */
function hitEdge(
  controller: CanvasController,
  edgeShape: EdgeShape | undefined,
  point: Point,
): string | undefined {
  if (pointerGestureActive(controller)) return undefined;
  const graph: CanvasGraphState = controller.getState();
  const viewport = controller.getViewport();
  const source = { registry: controller.registry, subgraphs: graph.subgraphs };
  if (hitTestNode(viewport, source, graph.nodes, point) !== undefined) return undefined;
  return hitTestSelectableEdge({ graph, viewport, ...source, edgeShape }, point);
}
