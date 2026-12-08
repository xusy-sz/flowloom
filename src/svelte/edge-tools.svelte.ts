/** `CanvasView.edgeTools/edgeHidden` 渲染层接线（票 14，spec §4.5）：悬停边满约
 * 400ms 在边中点揭示剪断钮，点击经 controller.removeEdge 删边（恰一张快照）；指针
 * 离开/移出按钮宽容区/Esc 收起，触屏与只读姿态不启用。edgeHidden 进入时清边选中
 * （零图变零快照）——连线视觉层卸载归 CanvasView 模板条件。定位走 $derived：图/
 * 视口变化即重算；按钮住画布本地屏幕坐标（不随世界层变换）。纯呈现旁挂，不进图/
 * undo/序列化。 */
import type { CanvasGraphState, CanvasViewport, EdgeShape, Point } from '../kernel/index';
import { edgeShapeOf, edgeWaypoints, graphToScreen, shapePolyline } from '../kernel/index';
import type { CanvasController } from './controller';
import { elementRect } from './input-normalize';

/** 悬停揭示延时（票 14「约 400ms」，spec §4.5 取 400）。 */
export const EDGE_CUT_HOVER_MS = 400;
/** 指针移向按钮的宽容区（屏幕 px）：边命中半径 8、按钮半径约 11——18 内不收起。 */
export const EDGE_CUT_GRACE_PX = 18;

export interface EdgeCutTarget {
  readonly edgeId: string;
  /** 画布本地屏幕坐标（剪断钮绝对定位 left/top）。 */
  readonly x: number;
  readonly y: number;
}

/** 工具依赖：props/镜像全走 getter（组件初始化期建一次，变更自动跟）。 */
export interface EdgeToolsDeps {
  readonly controller: CanvasController;
  /** 剪断工具开关（CanvasView.edgeTools 并入只读姿态的结果）。 */
  readonly enabled: () => boolean;
  /** 连线隐藏态（CanvasView.edgeHidden）：隐藏时无悬停剪断且清边选中。 */
  readonly hidden: () => boolean;
  readonly hoveredEdge: () => string | undefined;
  readonly pointerType: () => string | undefined;
  /** 边冻结判据（controller.isEdgeLocked——与 Delete 同一 isEdgeFrozen 单点）。 */
  readonly edgeLocked: (edgeId: string) => boolean;
  readonly graph: () => CanvasGraphState;
  readonly viewport: () => CanvasViewport;
  readonly edgeShape: () => EdgeShape | undefined;
  readonly root: () => HTMLElement | undefined;
}

export interface EdgeToolsView {
  /** 当前揭示的剪断钮（undefined=不渲染——缺省关零 DOM/零行为变化）。 */
  readonly target: EdgeCutTarget | undefined;
  /** 点击剪断：删当前揭示边（恰一张快照）；无揭示边 false 零快照。 */
  cut(): boolean;
}

/** 揭示/收起/剪断状态机（票 14）：状态住 $state（模板经 target 订阅），监听挂根。 */
class EdgeToolsRuntime implements EdgeToolsView {
  private shownEdgeId = $state<string | undefined>();
  private suppressedEdgeId: string | undefined; // Esc/剪断后抑制同一悬停复现
  private lastPoint: Point | undefined; // 非反应式：宽限判定只在切换/事件时读

  /** 当前按钮（图/视口/边形状变化即重算；边消失→undefined 自动收起）。 */
  readonly target = $derived.by(() => {
    const id = this.shownEdgeId;
    return id === undefined ? undefined : edgeCutTarget(this.deps, id);
  });

  constructor(private readonly deps: EdgeToolsDeps) {}

  /** 揭示计时（$effect 体）：悬停边变化即重排；触屏/关档/隐藏立即收起。 */
  reveal(): (() => void) | void {
    if (this.deps.pointerType() === 'touch') return this.reset();
    if (!this.deps.enabled() || this.deps.hidden()) return this.reset();
    const id = this.deps.hoveredEdge();
    if (id === undefined) {
      this.suppressedEdgeId = undefined;
      if (!this.nearButton()) this.dismiss();
      return;
    }
    if (id === this.suppressedEdgeId || id === this.shownEdgeId) return;
    if (this.deps.edgeLocked(id)) return this.reset(); // 冻结边（任一端锁定）不可剪
    this.suppressedEdgeId = undefined;
    const timer = setTimeout(() => {
      this.shownEdgeId = id;
    }, EDGE_CUT_HOVER_MS);
    return () => clearTimeout(timer);
  }

  /** 进入隐藏清边选中（$effect 体）：交互态零图变零快照。 */
  clearHiddenSelection(): void {
    if (this.deps.hidden()) this.deps.controller.clearEdgeSelection();
  }

  /** 点击剪断（组件回调直传——箭头字段保 this 绑定）；冻结边拒绝零快照。 */
  cut = (): boolean => {
    const id = this.shownEdgeId;
    if (id === undefined) return false;
    this.suppressedEdgeId = id;
    this.dismiss();
    if (this.deps.edgeLocked(id)) return false;
    return this.deps.controller.removeEdge(id);
  };

  /** 根监听（$effect 体；根晚绑定/重挂由返回的清理收口）。 */
  bind(): () => void {
    const el = this.deps.root();
    if (el === undefined) return () => {};
    const onMove = (e: PointerEvent): void => this.onMove(el, e);
    const onLeave = (): void => this.onLeave();
    const onKey = (e: KeyboardEvent): void => this.onKey(e);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('keydown', onKey, true);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('keydown', onKey, true);
    };
  }

  /** 指针移动：离开边且远离按钮=真离开（hovered 同值不再触发 effect 时靠此路）。 */
  private onMove(el: HTMLElement, e: PointerEvent): void {
    const rect = elementRect(el);
    this.lastPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (this.shownEdgeId === undefined || this.deps.hoveredEdge() !== undefined) return;
    if (!this.nearButton()) this.dismiss();
  }

  private onLeave(): void {
    this.lastPoint = undefined;
    this.dismiss();
  }

  /** Esc 收起（捕获层先于画布键盘桥：只收工具不退出/清选区；同一悬停不再复现）。 */
  private onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
    if (this.shownEdgeId === undefined) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.suppressedEdgeId = this.deps.hoveredEdge();
    this.dismiss();
  }

  /** 指针在剪断钮宽容区内=移向按钮而非离开边（keep 住揭示）。 */
  private nearButton(): boolean {
    const button = this.target;
    const point = this.lastPoint;
    if (button === undefined || point === undefined) return false;
    return Math.hypot(point.x - button.x, point.y - button.y) <= EDGE_CUT_GRACE_PX;
  }

  private dismiss(): void {
    this.shownEdgeId = undefined;
  }

  /** 关档/触屏/隐藏的统一收场：清抑制再收起（下次启用重新计时）。 */
  private reset(): void {
    this.suppressedEdgeId = undefined;
    this.dismiss();
  }
}

/** 建剪断工具并挂三个 $effect（组件初始化期调用一次；状态机住 runtime）。 */
export function createEdgeTools(deps: EdgeToolsDeps): EdgeToolsView {
  const runtime = new EdgeToolsRuntime(deps);
  $effect(() => runtime.reveal());
  $effect(() => runtime.clearHiddenSelection());
  $effect(() => runtime.bind());
  return runtime;
}

/** 边中点画布本地屏幕坐标：形状折线弧长中点经视口变换（中继点/形状同源）。 */
function edgeCutTarget(deps: EdgeToolsDeps, edgeId: string): EdgeCutTarget | undefined {
  const graph = deps.graph();
  const edge = graph.edges.find((candidate) => candidate.id === edgeId);
  if (edge === undefined || deps.edgeLocked(edgeId)) return undefined;
  const world = {
    registry: deps.controller.registry,
    subgraphs: graph.subgraphs,
    nodes: graph.nodes,
  };
  const points = pathPoints(edgeWaypoints(world, edge), edgeShapeOf(world, edge));
  const screen = graphToScreen(deps.viewport(), polylineMidpoint(points));
  return { edgeId, x: screen.x, y: screen.y };
}

/** 全程形状折线（逐段 shapePolyline 拼接、去重端点）——中点定位用。 */
function pathPoints(waypoints: readonly Point[], shape: EdgeShape): Point[] {
  const points: Point[] = [];
  for (let i = 0; i + 1 < waypoints.length; i += 1) {
    const segment = shapePolyline(waypoints[i]!, waypoints[i + 1]!, shape);
    points.push(...(i === 0 ? segment : segment.slice(1)));
  }
  return points.length > 0 ? points : [{ x: 0, y: 0 }];
}

/** 折线弧长中点（零长退化取首点）——按钮贴路径中点而非包围盒中心。 */
function polylineMidpoint(points: readonly Point[]): Point {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += distance(points[i - 1]!, points[i]!);
  if (total === 0) return points[0]!;
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1]!;
    const to = points[i]!;
    const length = distance(from, to);
    if (walked + length >= total / 2) return along(from, to, (total / 2 - walked) / length);
    walked += length;
  }
  return points[points.length - 1]!;
}

/** 线段上 t 比例点（零长段回落起点——除法守卫）。 */
function along(from: Point, to: Point, t: number): Point {
  const ratio = Number.isFinite(t) ? t : 0;
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
