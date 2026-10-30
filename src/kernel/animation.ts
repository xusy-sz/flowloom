/** 动画内核（票 12，吃 05 §2/§4 定稿 + 21 §4 修订）：配置面见 animation-config.ts；
 * 本模块持**计划**的纯算术——入场时间线、镜头目标与插值、位移向量、边生长前缀，
 * 以及 run/结果公共类型。零 DOM / 零 Svelte / 零依赖（红线：kernel 只出计划，
 * DOM 过渡与 rAF 全归渲染层）。 */
import type { CanvasGraphState, CanvasNode, CanvasViewport, EdgeShape } from './types';
import type { DefSource, Rect, Size } from './geometry';
import { nodeRect } from './geometry';
import { shapePolyline } from './edge-shape';
import type { Bounds, Point, ViewportLimits } from './viewport';
import type {
  CameraDelay,
  EaseName,
  ResolvedAnimationConfig,
  ResolvedLiftAnimationConfig,
} from './animation-config';

export * from './animation-config';

/** 动画频道（21 §4）：入场/飞行共用 `graph`（互斥），细节卡 `lift` 独立，`tier`
 * 预留给未来的换档/视图过渡（本版不实装）。 */
export type AnimationChannel = 'graph' | 'lift' | 'tier';

/** 结果 reason 词表（21 §4 增 `noop`：无效 lift 等零状态变化）。 */
export type AnimationResultReason = 'aborted' | 'superseded' | 'disposed' | 'noop';

/** 单次 run 的结果（永不 reject——所有失败路径都是 resolve + reason，01 §5.2）。 */
export interface AnimationResult {
  /** 所有视觉轨道到达终点。用户接管镜头也算 true（内容轨没被打断）。 */
  completed: boolean;
  /** completed=false 时：aborted（signal/close）| superseded（新 run 顶替）|
   *  disposed（视图卸载）| noop（无效目标，零状态变化）。 */
  reason?: AnimationResultReason;
  /** 镜头轨被用户手势接管（视口保持用户值，内容轨照常走完）。 */
  cameraInterrupted?: boolean;
  /** 关档 / 减动 / 空目标 / 全零时长 / 无渲染层：0ms 收尾。 */
  instant?: boolean;
}

/** 统一 run 句柄（每频道至多一个；`finished` 永不 reject）。 */
export interface AnimationRun {
  readonly channel: AnimationChannel;
  readonly finished: Promise<AnimationResult>;
  abort(reason: AnimationResultReason): void;
}

/** 细节卡开场 run 请求（21 §7）：from/to 为画布本地屏幕矩形，viewSize 为可视区；
 * 效果实装归 22，本票只出类型（驱动接口占位返回 instant/noop）。 */
export interface LiftRunRequest {
  nodeId: string;
  from: Rect;
  to: Rect;
  viewSize: Size;
  config: ResolvedLiftAnimationConfig;
}

/** 入场镜头目标输入（05 §2 单形：入场与自由飞行同一套几何）。 */
export interface CameraTargetInput {
  rect: Bounds;
  size: Size;
  current: CanvasViewport;
  config: ResolvedAnimationConfig;
  limits: ViewportLimits;
}

/** 入场时间线（05 §4）：三轨绝对起止——同一条时间线的三个 offset，宿主不编排分段。 */
export interface AnimationTimeline {
  edgeStart: number;
  edgeEnd: number;
  nodeStart: number;
  /** = node.stagger（错峰步长；第 i 个节点窗口起点 = nodeStart + i × nodeSpacing）。 */
  nodeSpacing: number;
  nodeEnd: number;
  camStart: number;
  camEnd: number;
  /** max(edgeEnd, nodeEnd, camEnd)——完整节奏的总长（不含 06 调参台的 500ms 停住）。 */
  total: number;
}

/** 镜头轨起点（三档：与边并行 / 边收尾后 / 节点收尾后）。 */
function cameraStart(
  delay: CameraDelay,
  edgeStart: number,
  edgeEnd: number,
  nodeEnd: number,
): number {
  if (delay === 'afterEdges') return edgeEnd;
  if (delay === 'afterNodes') return nodeEnd;
  return edgeStart;
}

/** 时间线编译（纯算术，05 §4 逐式）：`n = max(0, nodeCount)`——零新增节点时节点轨
 * 仍占一个窗口（不产生负延迟；总长由边/镜头决定）。 */
export function compileEntryTimeline(
  config: ResolvedAnimationConfig,
  nodeCount: number,
): AnimationTimeline {
  const edgeStart = config.entryDelay;
  const edgeEnd = edgeStart + config.edge.duration;
  const nodeStart = edgeStart + config.edge.duration * config.node.overlap;
  const spacing = config.node.stagger;
  const lastStart = nodeStart + spacing * Math.max(0, nodeCount - 1);
  const nodeEnd = lastStart + config.node.duration;
  const camStart = cameraStart(config.camera.delay, edgeStart, edgeEnd, nodeEnd);
  const camEnd = camStart + config.camera.duration;
  return {
    edgeStart,
    edgeEnd,
    nodeStart,
    nodeSpacing: spacing,
    nodeEnd,
    camStart,
    camEnd,
    total: Math.max(edgeEnd, nodeEnd, camEnd),
  };
}

/** 缓动表（ANIM_EASING.spring == 06 原型公式：阻尼比约 0.7、约 4% 过冲）。 */
export const ANIM_EASING: Record<EaseName, (t: number) => number> = {
  linear: (t) => t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  spring: (t) => 1 - Math.exp(-6.3 * t) * (Math.cos(6.42 * t) + 0.98 * Math.sin(6.42 * t)),
};

/** 缩放夹取（镜头目标恒在视口限内——与 zoomAt/fitView 同源）。 */
function clampScale(scale: number, limits: ViewportLimits): number {
  return Math.min(limits.maxScale, Math.max(limits.minScale, scale));
}

/** 矩形是否完整可见（when:'ifNeeded' 的判据：四边皆在容器内——不校验缩放档）。 */
function rectVisible(rect: Bounds, current: CanvasViewport, size: Size): boolean {
  const left = (rect.minX - current.offsetX) * current.scale;
  const top = (rect.minY - current.offsetY) * current.scale;
  const right = (rect.maxX - current.offsetX) * current.scale;
  const bottom = (rect.maxY - current.offsetY) * current.scale;
  return left >= 0 && top >= 0 && right <= size.width && bottom <= size.height;
}

/** 定心落点：包围盒中心放到屏幕 (anchor × 宽, 0.5 × 高)；offset = 中心 − 落点屏幕/scale
 * （视口变换单点约定见 viewport.ts 文件头）。 */
function focusViewport(rect: Bounds, scale: number, anchor: number, size: Size): CanvasViewport {
  const center = { x: (rect.minX + rect.maxX) / 2, y: (rect.minY + rect.maxY) / 2 };
  return {
    scale,
    offsetX: center.x - (size.width * anchor) / scale,
    offsetY: center.y - size.height / 2 / scale,
  };
}

/** 入场镜头目标（05 §2）：mode='zoom' 吃**绝对** camera.scale，'pan' 保持当前缩放；
 * 结果夹 viewportLimits；`when:'ifNeeded'` 且目标已完整可见 → undefined（不立镜头轨）。 */
export function entryCameraViewport(input: CameraTargetInput): CanvasViewport | undefined {
  const { rect, size, current, config, limits } = input;
  if (size.width <= 0 || size.height <= 0) return undefined;
  if (config.camera.when === 'ifNeeded' && rectVisible(rect, current, size)) return undefined;
  const wanted = config.camera.mode === 'pan' ? current.scale : config.camera.scale;
  return focusViewport(rect, clampScale(wanted, limits), config.camera.anchor, size);
}

/** 任意飞行的目标视口（点/矩形/并集矩形同一条路）：scale 缺省=保持当前（纯平移，Q7），
 * anchor 缺省=camera.anchor；结果夹 limits；零容器 undefined。 */
export function viewportFocus(
  input: CameraTargetInput & { scale?: number; anchor?: number },
): CanvasViewport | undefined {
  const { rect, size, current, config, limits } = input;
  if (size.width <= 0 || size.height <= 0) return undefined;
  const scale = clampScale(input.scale ?? current.scale, limits);
  return focusViewport(rect, scale, input.anchor ?? config.camera.anchor, size);
}

/** 视口插值（屏幕平移空间 cam = −offset × scale 线性——与 06 原型同一条路径；
 * **不是** offset 空间插值：那个在有缩放差时会走出弧线）。端点精确回原值。 */
export function tweenViewport(from: CanvasViewport, to: CanvasViewport, t: number): CanvasViewport {
  if (t <= 0) return { ...from };
  if (t >= 1) return { ...to };
  const camFromX = -from.offsetX * from.scale;
  const camFromY = -from.offsetY * from.scale;
  const camToX = -to.offsetX * to.scale;
  const camToY = -to.offsetY * to.scale;
  const scale = from.scale + (to.scale - from.scale) * t;
  const camX = camFromX + (camToX - camFromX) * t;
  const camY = camFromY + (camToY - camFromY) * t;
  return { scale, offsetX: -camX / scale, offsetY: -camY / scale };
}

/** 矩形中心（位移向量的原/目标点）。 */
function rectCenter(rect: { x: number; y: number; width: number; height: number }): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** offset 档出发方向（05 §2）：本批入边的邻居节点中心质心 → 本节点中心的方向
 * 单位向量；无入边/质心与中心重合 → (-1,0)（向左飞入的确定性兜底）。边端点按
 * 当前容器边的 to.nodeId 认；邻居缺位（孤儿边）跳过。 */
export function entryOffsetVector(
  node: CanvasNode,
  graph: CanvasGraphState,
  source: DefSource,
): Point {
  const center = rectCenter(nodeRect(source, node));
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (const edge of graph.edges) {
    if (edge.to.nodeId !== node.id) continue;
    const neighbour = graph.nodes.find((n) => n.id === edge.from.nodeId);
    if (neighbour === undefined) continue;
    const point = rectCenter(nodeRect(source, neighbour));
    sumX += point.x;
    sumY += point.y;
    count += 1;
  }
  if (count === 0) return { x: -1, y: 0 };
  const dx = sumX / count - center.x;
  const dy = sumY / count - center.y;
  const length = Math.hypot(dx, dy);
  return length === 0 ? { x: -1, y: 0 } : { x: dx / length, y: dy / length };
}

/** 贝塞尔前缀采样段数（06 原型 96 点折线的库侧档：64 段在本仓缩放档下已无棱）。 */
const PARTIAL_BEZIER_SAMPLES = 64;

/** 折线累计长度（前缀计算）。 */
function walkedLength(points: readonly Point[], count: number): number {
  let total = 0;
  for (let i = 1; i < count; i++) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return total;
}

/** 段内插值尾点（比例 r；零长段返回起点）。 */
function segmentTail(a: Point, b: Point, r: number): Point {
  return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r };
}

/** 折线按弧长比例取前缀：尾点落在目标长度的段内（线性插值），逐点累计。
 * `ratio ≤ 0` 单点、`ratio ≥ 1` 全点；零长折线返回首点。 */
function prefixPolyline(points: readonly Point[], ratio: number): Point[] {
  const first = points[0]!;
  if (ratio <= 0 || points.length < 2) return [first];
  if (ratio >= 1) return [...points];
  const total = walkedLength(points, points.length);
  if (total === 0) return [first];
  const target = total * ratio;
  const out: Point[] = [first];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1]!;
    const next = points[i]!;
    const segment = Math.hypot(next.x - previous.x, next.y - previous.y);
    if (walked + segment < target) {
      walked += segment;
      out.push(next);
      continue;
    }
    const r = segment === 0 ? 0 : (target - walked) / segment;
    out.push(segmentTail(previous, next, r));
    return out;
  }
  return out;
}

/** 边生长端点档（05 §5）：按弧长取折线前缀（bezier 采样 64 段，折线族原样）；
 * t=0 单点、t=1 全点、前缀长度/点数随 t 不减。渲染层用 `M/L` 拼接前缀串——
 * 逐帧重写 `d`，终态写回整条 `d`。 */
export function partialEdgePoints(a: Point, b: Point, shape: EdgeShape, t: number): Point[] {
  return prefixPolyline(shapePolyline(a, b, shape, PARTIAL_BEZIER_SAMPLES), t);
}
