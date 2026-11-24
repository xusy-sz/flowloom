/** 视口剔除接线（票 15，吃 09 §1/§6）：CanvasView 的剔除派生面——输入＝`cull` prop、
 * 图、视口、视图尺寸与钉住集读取器；输出＝可见节点/组/边粗筛参数。住独立模块
 * （placement/title-edit 先例：根组件 400 行红线）。**$derived、无 rAF 循环**：任一
 * 输入变化（平移/缩放/图变/尺寸/钉住集）自重算；纯函数全在 kernel/cull.ts。
 *
 * 钉住集**只为正确性钉**（09 §4）：aria-activedescendant 锚点、标题编辑目标、连线
 * 手势起点、reroute 拖拽边、动画 run（节点+边）、宿主 `pinnedIds`。**不钉**选区
 * （kernel 态，Ctrl+A 不该让剔除失效）、focus 集合、nodeLocks、readOnly。
 * 动画 run 的 pin 经驱动读取面（`pinnedNodeIds`/`pinnedEdgeIds`）；解除由驱动 run
 * 变更订阅推进的 `runEpoch()` 触发（run 起/落递增——settle 当拍即重算，不等下一次
 * 平移/缩放/图变）。
 *
 * fail-open：`viewSize` 未发布或 0×0 → 输出全 undefined（挂全量——jsdom/首帧/晚
 * 布局不炸）；尺寸发布后收窄。 */
import { nodeRectsOf, visibleGraphRect, visibleGroups, visibleNodes } from '../kernel/index';
import type {
  Bounds,
  CanvasGraphState,
  CanvasGroup,
  CanvasNode,
  CanvasViewport,
  EdgeCullOptions,
  Size,
} from '../kernel/index';
import type { CullOptions } from './canvas-props';
import type { CanvasController } from './controller';
import { collectPins } from './cull-pins';

/** 保留圈缺省（屏幕 px——所有缩放档一致；09 §1）。 */
export const CULL_DEFAULT_OVERSCAN_PX = 200;
/** 保留圈上限（屏幕 px——防宿主误传超大值把常驻 DOM 翻几倍）。 */
export const CULL_MAX_OVERSCAN_PX = 2000;

/** 剔除接线输入（全走 getter：读在 $derived 内即订阅——事件时点新鲜值）。 */
export interface CullViewDeps {
  controller: CanvasController;
  cull(): boolean | CullOptions | undefined;
  graph(): CanvasGraphState;
  viewport(): CanvasViewport;
  viewSize(): Size | undefined;
  /** 选区（aria-activedescendant 锚点钉住——读屏引用面）。 */
  selection(): ReadonlySet<string>;
  /** 标题编辑目标节点 id（浮层编辑器还在，节点不该消失）。 */
  titleEditNodeId(): string | undefined;
  /** 连线手势起点节点 id（拖线中）。 */
  linkOriginNodeId(): string | undefined;
  /** reroute 拖拽边 id（拖点中）。 */
  rerouteEdgeId(): string | undefined;
  /** 动画 run 变更代次（驱动起/落递增——settle 触发重算，pin 即时释放）。 */
  runEpoch(): number;
}

/** 剔除输出（cull 关/fail-open 时全 undefined——调用方回退全量）。 */
export interface CullView {
  readonly nodes: readonly CanvasNode[] | undefined;
  readonly groups: readonly CanvasGroup[] | undefined;
  readonly edgeCull: (EdgeCullOptions & { rect: Bounds }) | undefined;
}

interface CullModel {
  nodes?: readonly CanvasNode[];
  groups?: readonly CanvasGroup[];
  edgeCull?: EdgeCullOptions & { rect: Bounds };
}

/** 失效输出（关档/fail-open——全 undefined=调用方挂全量）。 */
const CULL_OFF: CullModel = {};

/** 建剔除派生面：`$derived` 单点（无 rAF 循环；任何输入变化自重算）。 */
export function createCullView(deps: CullViewDeps): CullView {
  const model = $derived.by(() => computeCull(deps));
  return {
    get nodes() {
      return model.nodes;
    },
    get groups() {
      return model.groups;
    },
    get edgeCull() {
      return model.edgeCull;
    },
  };
}

/** 一趟剔除（09 §3 口径表）：rect 不可判定（关档/尺寸未发布/非正）→ CULL_OFF。 */
function computeCull(deps: CullViewDeps): CullModel {
  const option = deps.cull();
  if (option === undefined || option === false) return CULL_OFF;
  void deps.runEpoch(); // 依赖：run 起/落即重算（pin 随 settle 释放）
  const size = deps.viewSize();
  const viewport = deps.viewport();
  const graph = deps.graph();
  const rect =
    size === undefined ? undefined : visibleGraphRect(viewport, size, overscanOf(option));
  if (rect === undefined) return CULL_OFF;
  const source = { registry: deps.controller.registry, subgraphs: graph.subgraphs };
  const pins = collectPins(deps, graph, option);
  return {
    nodes: visibleNodes(source, graph.nodes, rect, pins.nodes),
    groups: visibleGroups(graph.groups, rect),
    edgeCull: {
      rect,
      scale: viewport.scale,
      nodeRects: nodeRectsOf(source, graph.nodes),
      pinnedEdgeIds: pins.edges,
    },
  };
}

/** 保留圈解析：`true`=缺省；对象档读 `overscanPx`（缺省 200，clamp [0,2000]，
 * 非有限值回落缺省）。 */
function overscanOf(option: true | CullOptions): number {
  if (option === true) return CULL_DEFAULT_OVERSCAN_PX;
  const raw = option.overscanPx;
  if (raw === undefined || !Number.isFinite(raw)) return CULL_DEFAULT_OVERSCAN_PX;
  return Math.min(CULL_MAX_OVERSCAN_PX, Math.max(0, raw));
}
