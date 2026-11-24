/** 入场/飞行的**计划**生成（票 12，吃 05 §3/§4/§5 与 21 §4）：入场目标 → 时间线 →
 * 各轨道存在性 → run 终点；节点错峰次序（y,x,id）、offset 位移向量、退场时长。
 * 纯计算 + 只读 host（controller/root/props getter），不碰 DOM、不立 run——rAF 编排
 * 归 animation-driver.ts，视觉归 animation-edge/camera 与 Svelte transition。 */
import type {
  AnimationConfig,
  AnimationTimeline,
  Bounds,
  CanvasGraphState,
  CanvasNode,
  CanvasViewport,
  EdgeShape,
  Point,
  ResolvedAnimationConfig,
  Size,
} from '../kernel/index';
import {
  ANIM_EASING,
  compileEntryTimeline,
  entryCameraViewport,
  entryOffsetVector,
  nodesBounding,
  viewportFocus,
} from '../kernel/index';
import type { EntryRunOptions, EntryTargets, FlyPlan, FlyTarget } from './animation-types';
import type { CanvasController } from './controller';
import type { CameraTrack, CameraTrackSpec } from './animation-camera';
import type { NodeTransitionParams } from './animation-props';
import type { LiftProp } from './lift-props';
import { NODE_TRANSITION_NONE } from './animation-props';

/** 驱动宿主（CanvasView 装配）：root 用于查边元素，props 全走 getter（run 起点读，
 * 配置改动只影响下一次 run——01 §1.1）。 */
export interface AnimationDriverHost {
  controller: CanvasController;
  root(): HTMLElement | undefined;
  config(): AnimationConfig | undefined;
  edgeShape(): EdgeShape | undefined;
  edgeJump(): boolean;
  /** 抬升 prop getter（票 22，openLift 起点读）：不传/缺省=关（instant）。 */
  liftOptions?(): LiftProp | undefined;
}

/** 入场 run 的节点侧状态（transition 参数与 pin 名单的读面）。 */
export interface EntryState {
  config: ResolvedAnimationConfig;
  timeline: AnimationTimeline;
  startTime: number;
  index: ReadonlyMap<string, number>;
  offsets: ReadonlyMap<string, Point>;
  nodes: ReadonlySet<string>;
  removed: ReadonlySet<string>;
  pinned: ReadonlySet<string>;
  /** 边 pin 名单（票 15 剔除消费）：本批新增边与退场边。 */
  edges: ReadonlySet<string>;
  removedEdges: ReadonlySet<string>;
  pinnedEdges: ReadonlySet<string>;
}

/** graph 频道的一次 run 计划（入场/飞行共用：飞行只有 camera 轨）。 */
export interface GraphPlan {
  startTime: number;
  config: ResolvedAnimationConfig;
  entry?: EntryState;
  edgeIds: readonly string[];
  edgeEnd?: number;
  nodeEnd?: number;
  camera?: CameraTrackSpec;
  edgeMode: 'endpoint' | 'dash';
}

/** 毫秒时钟（performance.now 缺位回落 Date.now——测试/极端环境）。 */
export function now(): number {
  const perf = globalThis.performance;
  return typeof perf?.now === 'function' ? perf.now() : Date.now();
}

/** 画布可视区（run 起点读 root 的 client 尺寸；未挂载/零尺寸=0）。 */
export function viewSize(root: HTMLElement | undefined): Size {
  return root === undefined
    ? { width: 0, height: 0 }
    : { width: root.clientWidth, height: root.clientHeight };
}

/** 节点错峰次序（05 §4）：(y, x, id) 升序——确定性，不依赖图数组序；不在当前
 * 容器视图里的目标 id 不参与窗口编排（DOM 里也不会有它）。 */
export function orderEntryNodes(ids: readonly string[], graph: CanvasGraphState): string[] {
  const nodes = ids
    .map((id) => graph.nodes.find((node) => node.id === id))
    .filter((node): node is CanvasNode => node !== undefined);
  nodes.sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1));
  return nodes.map((node) => node.id);
}

/** offset 档位移表（起点 = 入边邻居方向 × node.offset）；非 offset 档空表。 */
function offsetMap(
  host: AnimationDriverHost,
  graph: CanvasGraphState,
  ordered: readonly string[],
  config: ResolvedAnimationConfig,
): ReadonlyMap<string, Point> {
  const offsets = new Map<string, Point>();
  if (config.node.style !== 'offset') return offsets;
  const source = { registry: host.controller.registry, subgraphs: graph.subgraphs };
  for (const id of ordered) {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    if (node === undefined) continue;
    const vector = entryOffsetVector(node, graph, source);
    offsets.set(id, { x: vector.x * config.node.offset, y: vector.y * config.node.offset });
  }
  return offsets;
}

function entryState(
  host: AnimationDriverHost,
  targets: EntryTargets,
  config: ResolvedAnimationConfig,
  startTime: number,
): EntryState {
  const graph = host.controller.getState();
  const ordered = orderEntryNodes(targets.nodes, graph);
  const nodes = new Set(ordered);
  const removed = new Set(targets.removedNodes);
  const edges = new Set(targets.edges);
  const removedEdges = new Set(targets.removedEdges);
  return {
    config,
    timeline: compileEntryTimeline(config, ordered.length),
    startTime,
    index: new Map(ordered.map((id, index) => [id, index])),
    offsets: offsetMap(host, graph, ordered, config),
    nodes,
    removed,
    pinned: new Set([...nodes, ...removed]),
    edges,
    removedEdges,
    pinnedEdges: new Set([...edges, ...removedEdges]),
  };
}

/** 入场镜头轨（enabled/when/ifNeeded 全在 kernel 判；零容器/已可见 → 不立）。 */
function cameraSpec(
  host: AnimationDriverHost,
  targets: EntryTargets,
  config: ResolvedAnimationConfig,
  timeline: AnimationTimeline,
): CameraTrackSpec | undefined {
  if (targets.rect === undefined) return undefined;
  const from = host.controller.getViewport();
  const to = entryCameraViewport({
    rect: targets.rect,
    size: viewSize(host.root()),
    current: from,
    config,
    limits: host.controller.viewportLimits,
  });
  if (to === undefined) return undefined;
  return {
    from,
    to,
    delay: timeline.camStart,
    duration: config.camera.duration,
    easing: ANIM_EASING[config.camera.easing],
  };
}

/** 揭示档（05 §5）：显式 dash 或跨线桥开启 → dash（桥弧会被前缀破形）。 */
function edgeModeOf(config: ResolvedAnimationConfig, edgeJump: boolean): 'endpoint' | 'dash' {
  return config.edge.reveal === 'dash' || edgeJump ? 'dash' : 'endpoint';
}

/** 入场计划：只保留**存在视觉轨道**的窗口（纯退场批 → undefined → instant，Q4）。
 * 镜头缺位时不等 camEnd（05 §5「不为单条轨道等」）；`.total` 仍是完整节奏值。 */
export function planEntry(
  host: AnimationDriverHost,
  targets: EntryTargets,
  config: ResolvedAnimationConfig,
  options: EntryRunOptions,
): GraphPlan | undefined {
  const startTime = now();
  const state = entryState(host, targets, config, startTime);
  const edgeEnd = targets.edges.length > 0 ? state.timeline.edgeEnd : undefined;
  const nodeEnd = state.nodes.size > 0 ? state.timeline.nodeEnd : undefined;
  const camera =
    options.camera === false || !config.camera.enabled
      ? undefined
      : cameraSpec(host, targets, config, state.timeline);
  const cameraEnd = camera === undefined ? 0 : camera.delay + camera.duration;
  const end = Math.max(edgeEnd ?? 0, nodeEnd ?? 0, cameraEnd);
  if (end <= 0) return undefined;
  return {
    startTime,
    config,
    entry: state,
    edgeIds: targets.edges,
    edgeEnd,
    nodeEnd,
    camera,
    edgeMode: edgeModeOf(config, host.edgeJump()),
  };
}

/** 飞行目标的包围盒（ids=节点并集；缺失全无 → undefined）。 */
function targetBounds(
  to: FlyTarget,
  graph: CanvasGraphState,
  controller: CanvasController,
): Bounds | undefined {
  if (to.kind === 'point') return { minX: to.x, minY: to.y, maxX: to.x, maxY: to.y };
  if (to.kind === 'rect') {
    return { minX: to.x, minY: to.y, maxX: to.x + to.width, maxY: to.y + to.height };
  }
  const ids = new Set(to.ids);
  const nodes = graph.nodes.filter((node) => ids.has(node.id));
  if (nodes.length === 0) return undefined;
  const rect = nodesBounding({ registry: controller.registry, subgraphs: graph.subgraphs }, nodes);
  return { minX: rect.x, minY: rect.y, maxX: rect.x + rect.width, maxY: rect.y + rect.height };
}

/** 飞行目标视口（scale 缺省保持当前；零容器/空目标 → undefined → instant）。 */
export function flyTarget(
  host: AnimationDriverHost,
  plan: FlyPlan,
  config: ResolvedAnimationConfig,
): CanvasViewport | undefined {
  const graph = host.controller.getState();
  const rect = targetBounds(plan.to, graph, host.controller);
  if (rect === undefined) return undefined;
  return viewportFocus({
    rect,
    size: viewSize(host.root()),
    current: host.controller.getViewport(),
    config,
    limits: host.controller.viewportLimits,
    scale: plan.scale,
    anchor: plan.anchor,
  });
}

/** 飞行 run 计划（只有 camera 轨；duration 已在调用方解析）。 */
export function planFly(
  host: AnimationDriverHost,
  config: ResolvedAnimationConfig,
  spec: { to: CanvasViewport; duration: number; easing: FlyPlan['easing'] },
): GraphPlan {
  return {
    startTime: now(),
    config,
    edgeIds: [],
    camera: {
      from: host.controller.getViewport(),
      to: spec.to,
      delay: 0,
      duration: spec.duration,
      easing: ANIM_EASING[spec.easing ?? config.camera.easing],
    },
    edgeMode: 'endpoint',
  };
}

/** run 终点（只算**存在**的轨道；镜头被接管后不再等它）。 */
export function graphEnd(plan: GraphPlan, camera: CameraTrack | undefined): number {
  let end = 0;
  if (plan.edgeEnd !== undefined) end = Math.max(end, plan.edgeEnd);
  if (plan.nodeEnd !== undefined) end = Math.max(end, plan.nodeEnd);
  if (camera !== undefined && !camera.interrupted) end = Math.max(end, camera.end);
  return end;
}

/** 无进场参数、只有退场时长（不在 run 的新增节点/纯退场窗口）。 */
export function outOnly(duration: number): NodeTransitionParams {
  return { in: NODE_TRANSITION_NONE.in, out: { duration: Math.max(0, duration) } };
}

/** 入场节点过渡参数（params thunk 在过渡开始那刻调用）：窗口起点 − now；退场只对
 * run.removedNodes 非零（exitDuration）。 */
export function entryNodeParams(
  state: EntryState,
  nodeId: string,
  at: number,
): NodeTransitionParams {
  const outDuration = state.removed.has(nodeId) ? state.config.node.exitDuration : 0;
  const index = state.index.get(nodeId);
  if (index === undefined) return outOnly(outDuration);
  const delay =
    state.startTime + state.timeline.nodeStart + state.timeline.nodeSpacing * index - at;
  const offset = state.offsets.get(nodeId);
  return {
    in: {
      duration: state.config.node.duration,
      delay,
      easing: ANIM_EASING[state.config.node.easing],
      offsetX: offset?.x ?? 0,
      offsetY: offset?.y ?? 0,
    },
    out: { duration: outDuration },
  };
}
