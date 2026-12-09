/** 边生长轨道（票 12，吃 05 §5 与 01 §2.3）：入场 run 内对**本批新增边**逐帧改写
 * 呈现——端点档（缺省）按弧长前缀重写 `d`；dash 档 `pathLength=1` +
 * `stroke-dasharray="1 1"` + `dashoffset 1→0`（06 标定 A 法：Chrome 下无需 ×scale）。
 * 箭头是独立 `<path>`，按视觉进度末段 `arrowFade` 淡入。
 *
 * 真源纪律：`d` 属性仍由 CanvasLinks 的响应式模型写入；本轨道只在动画帧覆盖它，
 * 并在每帧读回「不是自己写的」值——那是 Svelte 重算出的整条 `d`（图变/尺度变），
 * 记作终态；run 收尾写回最后捕获的整条 `d`（不自拼终态串，四型形状/圆角/桥归
 * link-render 单源）。箭头/虚线档的 inline 覆写同样在收尾撤净（host CSS 不被库
 * 动画压过——05 §7 focus/dim 接缝）。跨线桥开启时端点档退化为 dash（桥弧由整条
 * 路径决定，前缀会破桥形——05 §5 记档；档位决定归驱动，本模块只执行）。 */
import type { CanvasController } from './controller';
import type { EdgeShape, Point, ResolvedAnimationConfig, ShapeWorld } from '../kernel/index';
import { ANIM_EASING, edgeShapeOf, edgeWaypoints, partialEdgePoints } from '../kernel/index';

export interface EdgeGrowthHost {
  root(): HTMLElement | undefined;
  controller: CanvasController;
  /** 全局边形状缺省（CanvasView prop 的实时读——与 CanvasLinks 同源）。 */
  edgeShape(): EdgeShape | undefined;
}

export interface EdgeGrowth {
  /** 跑一帧（elapsed=自 run 起点的毫秒）。 */
  update(elapsed: number): void;
  /** 收尾：终态写回 + 撤净 inline/属性覆写（supersede/abort/正常完成同路）。 */
  finish(): void;
}

/** 数值串（两位小数——rAF 每帧写 d，控制串长）。 */
function fmt(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function pushPoint(out: Point[], point: Point): void {
  const last = out[out.length - 1];
  if (last !== undefined && samePoint(last, point)) return;
  out.push(point);
}

function polylineLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return total;
}

function polylinePath(points: readonly Point[]): string {
  let d = `M ${fmt(points[0]!.x)} ${fmt(points[0]!.y)}`;
  for (let i = 1; i < points.length; i++) d += ` L ${fmt(points[i]!.x)} ${fmt(points[i]!.y)}`;
  return d;
}

/** 弧长前缀串（整条边按段合成）：中继点分段各自取前缀，已完成段全点、当前段部分
 * 点，尾点落在目标弧长处——reroute 拖点被跟随，桥/圆角由收尾写回的整条 `d` 承担。 */
export function edgePrefixPath(
  waypoints: readonly Point[],
  shape: EdgeShape,
  progress: number,
): string {
  const first = waypoints[0];
  if (first === undefined) return '';
  const out: Point[] = [first];
  if (waypoints.length < 2) return polylinePath(out);
  const segments = waypoints.slice(1).map((b, i) => {
    const a = waypoints[i]!;
    const points = partialEdgePoints(a, b, shape, 1);
    return { a, b, points, length: polylineLength(points) };
  });
  const total = segments.reduce((sum, segment) => sum + segment.length, 0);
  const target = Math.min(1, Math.max(0, progress)) * total;
  let walked = 0;
  for (const segment of segments) {
    if (target >= walked + segment.length) {
      for (const point of segment.points.slice(1)) pushPoint(out, point);
      walked += segment.length;
      continue;
    }
    if (target <= walked) break;
    const ratio = segment.length === 0 ? 0 : (target - walked) / segment.length;
    for (const point of partialEdgePoints(segment.a, segment.b, shape, ratio).slice(1)) {
      pushPoint(out, point);
    }
    break;
  }
  return polylinePath(out);
}

/** 箭头淡入不透明度：视觉进度 p ≥ 1 − fade 起线性升到 1（fade=0 → 到终点才亮）。 */
export function arrowOpacity(progress: number, fade: number): number {
  if (fade <= 0) return progress >= 1 ? 1 : 0;
  const start = 1 - fade;
  if (progress <= start) return 0;
  return Math.min(1, (progress - start) / fade);
}

/** 元素索引（首帧建一次；晚到元素按需补查——正常批在同一 flush 落地）。 */
class EdgeElements {
  private paths: Map<string, SVGPathElement> | undefined;
  private arrows: Map<string, Element> | undefined;

  constructor(private readonly root: () => HTMLElement | undefined) {}

  private build(): void {
    const paths = new Map<string, SVGPathElement>();
    const arrows = new Map<string, Element>();
    for (const el of this.root()?.querySelectorAll('[data-fl-edge]') ?? []) {
      const id = el.getAttribute('data-fl-edge');
      if (id !== null) paths.set(id, el as SVGPathElement);
    }
    for (const el of this.root()?.querySelectorAll('[data-fl-arrow]') ?? []) {
      const id = el.getAttribute('data-fl-arrow');
      if (id !== null) arrows.set(id, el);
    }
    this.paths = paths;
    this.arrows = arrows;
  }

  private late(select: string, attribute: string, id: string): Element | undefined {
    const root = this.root();
    if (root === undefined) return undefined;
    for (const el of root.querySelectorAll(select)) {
      if (el.getAttribute(attribute) === id) return el;
    }
    return undefined;
  }

  path(id: string): SVGPathElement | undefined {
    if (this.paths === undefined) this.build();
    const found = this.paths!.get(id);
    if (found !== undefined) return found;
    const late = this.late('[data-fl-edge]', 'data-fl-edge', id) as SVGPathElement | undefined;
    if (late !== undefined) this.paths!.set(id, late);
    return late;
  }

  arrow(id: string): Element | undefined {
    if (this.arrows === undefined) this.build();
    const found = this.arrows!.get(id);
    if (found !== undefined) return found;
    const late = this.late('[data-fl-arrow]', 'data-fl-arrow', id);
    if (late !== undefined) this.arrows!.set(id, late);
    return late;
  }
}

interface EdgeState {
  /** 最后一次由 Svelte（或任何外部写者）落下的整条 d。 */
  fullD: string;
  /** 本轨道上一帧写下的串（用于识别外部写入）。 */
  written: string | undefined;
  /** 箭头原有 inline opacity（收尾还原）。 */
  arrowOpacity: string;
}

/** 建边生长轨道（只对本批新增边；非 run 边零触碰）。 */
export interface EdgeGrowthSpec {
  ids: readonly string[];
  config: ResolvedAnimationConfig;
  /** 边轨道起点（相对 run 起点的毫秒——timeline.edgeStart）。 */
  start: number;
  mode: 'endpoint' | 'dash';
  host: EdgeGrowthHost;
}

class EdgeGrowthImpl implements EdgeGrowth {
  private readonly elements: EdgeElements;
  private readonly states = new Map<string, EdgeState>();
  private readonly ease: (t: number) => number;
  private readonly duration: number;

  constructor(private readonly spec: EdgeGrowthSpec) {
    this.elements = new EdgeElements(spec.host.root);
    this.ease = ANIM_EASING[spec.config.edge.easing];
    this.duration = Math.max(1, spec.config.edge.duration);
  }

  update(elapsed: number): void {
    const progress = Math.min(1, Math.max(0, (elapsed - this.spec.start) / this.duration));
    if (progress <= 0) return;
    const eased = Math.min(1, Math.max(0, this.ease(progress)));
    for (const id of this.spec.ids) {
      const state = this.stateOf(id);
      if (state === undefined) continue;
      if (this.spec.mode === 'endpoint') this.drawEndpoint(id, eased, state);
      else this.drawDash(id, eased);
      this.drawArrow(id, eased);
    }
  }

  finish(): void {
    for (const [id, state] of this.states) this.restore(id, state);
    this.states.clear();
  }

  private stateOf(id: string): EdgeState | undefined {
    const existing = this.states.get(id);
    if (existing !== undefined) return existing;
    const path = this.elements.path(id);
    if (path === undefined) return undefined;
    const arrow = this.elements.arrow(id) as SVGElement | undefined;
    const state: EdgeState = {
      fullD: path.getAttribute('d') ?? '',
      written: undefined,
      arrowOpacity: arrow?.style.opacity ?? '',
    };
    this.states.set(id, state);
    return state;
  }

  private drawEndpoint(id: string, progress: number, state: EdgeState): void {
    const path = this.elements.path(id);
    if (path === undefined) return;
    const current = path.getAttribute('d') ?? '';
    const baseline = state.written === undefined ? state.fullD : state.written;
    if (current !== baseline) state.fullD = current; // 外部重算的整条 d —— 记作终态
    const graph = this.spec.host.controller.getState();
    const edge = graph.edges.find((candidate) => candidate.id === id);
    if (edge === undefined) return;
    const world: ShapeWorld = {
      registry: this.spec.host.controller.registry,
      nodes: graph.nodes,
      subgraphs: graph.subgraphs,
      groups: graph.groups,
      edgeShape: this.spec.host.edgeShape(),
    };
    const d = edgePrefixPath(edgeWaypoints(world, edge), edgeShapeOf(world, edge), progress);
    path.setAttribute('d', d);
    state.written = d;
  }

  private drawDash(id: string, progress: number): void {
    const path = this.elements.path(id);
    if (path === undefined) return;
    path.setAttribute('pathLength', '1');
    path.setAttribute('stroke-dasharray', '1 1');
    path.setAttribute('stroke-dashoffset', fmt(1 - progress));
  }

  private drawArrow(id: string, progress: number): void {
    const arrow = this.elements.arrow(id) as SVGElement | undefined;
    if (arrow === undefined) return;
    arrow.style.opacity = fmt(arrowOpacity(progress, this.spec.config.edge.arrowFade));
  }

  private restore(id: string, state: EdgeState): void {
    const path = this.elements.path(id);
    if (path !== undefined) {
      if (this.spec.mode === 'endpoint') path.setAttribute('d', state.fullD);
      path.removeAttribute('pathLength');
      path.removeAttribute('stroke-dasharray');
      path.removeAttribute('stroke-dashoffset');
    }
    const arrow = this.elements.arrow(id) as SVGElement | undefined;
    if (arrow === undefined) return;
    if (state.arrowOpacity === '') arrow.style.removeProperty('opacity');
    else arrow.style.opacity = state.arrowOpacity;
  }
}

export function createEdgeGrowth(spec: EdgeGrowthSpec): EdgeGrowth {
  return new EdgeGrowthImpl(spec);
}
