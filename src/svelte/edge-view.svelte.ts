/** 边渲染层交互组合件（集成期自 CanvasView 抽出守 400 行红线——edge-tools/
 * edge-hover 两件同源）：悬停命中（ticket 13）+ 悬停剪断工具（ticket 14）一次建好。
 * edgeHidden 时悬停命中短路、剪断工具收起；只读/触屏不启用剪断。 */
import type { CanvasGraphState, CanvasViewport, EdgeShape } from '../kernel/index';
import type { CanvasController } from './controller';
import { createEdgeHover, type EdgeHoverView } from './edge-hover.svelte';
import { createEdgeTools, type EdgeToolsView } from './edge-tools.svelte';

export interface EdgeViewDeps {
  controller: CanvasController;
  root: () => HTMLElement | undefined;
  edgeShape: () => EdgeShape | undefined;
  /** 剪断工具总开关（CanvasView.edgeTools ∧ 非只读——由组件求值）。 */
  enabled: () => boolean;
  /** 连线视觉层隐藏（悬停几何短路 + 剪断收起 + 清边选中）。 */
  hidden: () => boolean;
  graph: () => CanvasGraphState;
  viewport: () => CanvasViewport;
}

export interface EdgeView {
  readonly hover: EdgeHoverView;
  readonly tools: EdgeToolsView;
}

export function createEdgeView(deps: EdgeViewDeps): EdgeView {
  const hover = createEdgeHover(deps.controller, deps.root, deps.edgeShape, deps.hidden);
  const tools = createEdgeTools({
    controller: deps.controller,
    enabled: deps.enabled,
    hidden: deps.hidden,
    hoveredEdge: () => hover.edgeId,
    pointerType: () => hover.pointerType,
    edgeLocked: (edgeId) => deps.controller.isEdgeLocked(edgeId),
    graph: deps.graph,
    viewport: deps.viewport,
    edgeShape: deps.edgeShape,
    root: deps.root,
  });
  return { hover, tools };
}
