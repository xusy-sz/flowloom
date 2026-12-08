/** 边悬停渲染层内部缝（票 13）：画布根 pointermove 记画布本地屏幕点，内核命中算
 * hoveredEdge（节点/端口优先让位——节点是上层对象，命中节点即不悬停边；边路径
 * 命中复用 reroute 几何与可选中面），供 CanvasLinks 落 data-fl-edge-hover。不是
 * SVG DOM 事件（连线层 pointer-events:none），也不进图/undo/选区态——纯呈现旁挂。
 * 挂根监听/根重挂由 bind 的返回值收口（group-hover 先例）。
 * 票 14 增 pointerType 读面：悬停剪断工具据 `touch` 关闭（触屏没有 hover 语义）。
 * 票 14 增 hidden 读面：`CanvasView.edgeHidden` 时跳过边命中并清 hovered——隐藏态
 * 不跑 hitTestSelectableEdge（正常态保留 data-fl-edge-hover 钩子）。 */
import type { CanvasGraphState, EdgeShape, Point } from '../kernel/index';
import { hitTestNode, hitTestSelectableEdge, hittableNodes } from '../kernel/index';
import type { CanvasController } from './controller';
import { pointerGestureActive } from './canvas-gesture';
import { bindRootPointer } from './root-pointer';

export interface EdgeHoverView {
  readonly edgeId: string | undefined;
  /** 最近一次画布根指针事件的 pointerType（票 14：'touch' 不启用悬停剪断）。 */
  readonly pointerType: string | undefined;
}

export function createEdgeHover(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
  edgeShape: () => EdgeShape | undefined,
  hidden?: () => boolean,
): EdgeHoverView {
  let hovered = $state<string | undefined>();
  let pointerType = $state<string | undefined>();
  const clear = (): void => {
    hovered = undefined;
  };
  /** 指针移动：隐藏态直接清空（票 14——不跑边命中/几何订阅）。 */
  const move = (point: Point, type: string | undefined): void => {
    if (hidden?.() === true) return clear();
    pointerType = type;
    hovered = hitEdge(controller, edgeShape(), point);
  };

  /** 隐藏态清悬停（票 14）：翻转即收，不依赖下一次 pointermove。 */
  $effect(() => {
    if (hidden?.() === true) clear();
  });
  $effect(() => bindHover(root, move, clear));
  return {
    get edgeId() {
      return hovered;
    },
    get pointerType() {
      return pointerType;
    },
  };
}

/** 根监听挂载/重挂（$effect 收口；绑定体=共享 bindRootPointer）。 */
function bindHover(
  root: () => HTMLElement | undefined,
  move: (point: Point, pointerType: string | undefined) => void,
  clear: () => void,
): () => void {
  return bindRootPointer(root(), (point, event) => move(point, event.pointerType), clear);
}

/** 悬停命中（手势在途/节点占位=无；否则可选中边路径）。节点让位只认 hittableNodes
 * （票 10 复核 P0）：折叠组的隐藏成员不遮住其旧矩形下方的可见边；隐藏边本身由
 * hitTestEdgePath 的可命中边集（hittableEdges）剔除。 */
function hitEdge(
  controller: CanvasController,
  edgeShape: EdgeShape | undefined,
  point: Point,
): string | undefined {
  if (pointerGestureActive(controller)) return undefined;
  const graph: CanvasGraphState = controller.getState();
  const viewport = controller.getViewport();
  const source = { registry: controller.registry, subgraphs: graph.subgraphs };
  if (hitTestNode(viewport, source, hittableNodes(graph), point) !== undefined) return undefined;
  return hitTestSelectableEdge({ graph, viewport, ...source, edgeShape }, point);
}
