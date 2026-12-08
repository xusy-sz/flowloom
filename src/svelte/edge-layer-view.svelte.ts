/** 2D 边层响应式接线（票 18，spec §4.15）：CanvasView 的边层派生面——输入＝
 * 四机镜像（图/视口/选区/连线手势）+ `edgeLayer` 等呈现 props + 悬停边读取器；
 * 输出＝渲染计划（模式/SVG 撤轨边集/缓存路径/位图与裁剪面）。住独立模块（cull/
 * lod-view 同款先例：根组件 400 行红线；本模块只装配，纯逻辑在 edge-layer-canvas）。
 *
 * 反应式纪律：`$derived` 单点、无 rAF 循环——图/视口/选区/悬停/动画 run 代次任一
 * 变化自重算；路径串缓存实例住本闭包（按几何修订复用，平移缩放不重建）。2D 上下文
 * 探测只在挂载时做一次（环境已成定型；失败由组件 `unavailable()` 翻回 SVG）。 */

import type { EdgeShape } from '../kernel/index';
import type { RendererAnimationDriver } from './animation-driver';
import type { CanvasViewState } from './canvas-state.svelte';
import type { CanvasController } from './controller';
import { focusActive } from './focus-props';
import type { FocusSet } from './focus-props';
import {
  EdgeCanvasPathCache,
  canUseEdgeCanvas,
  edgeCanvasDevicePixelRatio,
  planEdgeCanvas,
  type EdgeCanvasPlan,
  type EdgeLayer,
} from './edge-layer-canvas';

/** 边层呈现 props 读取面（CanvasView 闭包一次给全貌；对象字面量在 $derived 内求值
 * 即订阅 runEpoch——动画 run 起/落会重算 pinned 边集）。 */
export interface EdgeLayerLook {
  edgeLayer?: EdgeLayer;
  edgeComponent?: unknown;
  edgeJump?: boolean;
  focus?: FocusSet | null;
  edgeShape?: EdgeShape;
  /** 动画 run 代次（剔除 pin 同款：起/落触发重算）。 */
  runEpoch?: number;
}

/** 接线输入（全走 getter：读在 $derived 内即订阅）。 */
export interface EdgeLayerViewDeps {
  controller: CanvasController;
  /** 四机镜像袋（canvas-state.svelte.ts——图/视口/选区/连线手势/尺寸单源）。 */
  view(): CanvasViewState;
  props(): EdgeLayerLook;
  /** 悬停边 id（edge-view 组合件读取面）。 */
  hoveredEdge(): string | undefined;
}

/** 边层派生输出：CanvasLinks（撤轨边集）与 CanvasEdgeLayer（计划）共读。 */
export interface EdgeLayerView {
  readonly plan: EdgeCanvasPlan;
  readonly mode: 'svg' | 'canvas';
  readonly canvasEdgeIds: ReadonlySet<string>;
  /** 组件实测 getContext 返回 null（探测通过但真实拿不到）→ 翻回 SVG 兜底。 */
  unavailable(): void;
}

/** 边选中集缺省（选区机未启用边选中时 undefined——分类面按空集）。 */
const EMPTY_EDGES: ReadonlySet<string> = new Set();

/** 建边层派生面：上下文探测一次 + `$derived` 计划单点。 */
export function createEdgeLayerView(
  controller: CanvasController,
  view: () => CanvasViewState,
  hoveredEdge: () => string | undefined,
  props: () => EdgeLayerLook,
): EdgeLayerView {
  const deps: EdgeLayerViewDeps = { controller, view, hoveredEdge, props };
  const cache = new EdgeCanvasPathCache();
  const supported = canUseEdgeCanvas();
  let failed = $state(false);
  const plan = $derived(buildPlan(deps, cache, supported && !failed));
  return {
    get plan() {
      return plan;
    },
    get mode() {
      return plan.mode;
    },
    get canvasEdgeIds() {
      return plan.canvasEdgeIds;
    },
    unavailable() {
      failed = true;
    },
  };
}

/** 一趟装配（票 18）：镜像+props 归一成纯层场景；动画 pin 边集按驱动可选读取。 */
function buildPlan(
  deps: EdgeLayerViewDeps,
  cache: EdgeCanvasPathCache,
  available: boolean,
): EdgeCanvasPlan {
  const view = deps.view();
  const look = deps.props(); // runEpoch 在此读取：动画 run 起/落即重算
  void view.graph; // 订阅图变更（镜像代理每次通知重包装）；几何取控制器原引用（缓存身份稳定）
  const graph = deps.controller.getState();
  return planEdgeCanvas(
    {
      source: { registry: deps.controller.registry, subgraphs: graph.subgraphs },
      graph,
      viewport: view.viewport,
      viewSize: view.viewSize,
      layer: look.edgeLayer,
      selectedNodes: view.selection.selected,
      selectedEdges: view.selection.edges ?? EMPTY_EDGES,
      hoveredEdgeId: deps.hoveredEdge(),
      animatedEdgeIds: animatedEdgeIds(deps.controller),
      hiddenEdgeIds: hiddenEdgeIds(view),
      hasEdgeComponent: look.edgeComponent !== undefined,
      edgeJump: look.edgeJump === true,
      focusActive: focusActive(look.focus) !== undefined,
      edgeShape: look.edgeShape,
      dpr: edgeCanvasDevicePixelRatio(),
      canvasAvailable: available,
    },
    cache,
  );
}

/** 动画 run 新增/退场边（驱动读取缝同 cull-pins：可选方法，未挂驱动=空）。 */
function animatedEdgeIds(controller: CanvasController): ReadonlySet<string> | undefined {
  const driver = controller.animationDriver as Partial<RendererAnimationDriver> | undefined;
  const ids = driver?.pinnedEdgeIds?.();
  return ids === undefined || ids.size === 0 ? undefined : ids;
}

/** 改连在途被隐藏边（link-render 按 movedEdgeId 隐藏——canvas 不得补画）。 */
function hiddenEdgeIds(view: CanvasViewState): ReadonlySet<string> | undefined {
  const gesture = view.link.gesture;
  if (gesture.kind !== 'drag' || gesture.movedEdgeId === undefined) return undefined;
  return new Set([gesture.movedEdgeId]);
}
