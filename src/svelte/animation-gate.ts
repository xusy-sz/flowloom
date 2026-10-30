/** 动画触发面的 controller 半边（票 12，吃 05 §2/§3 与 21 §4）：applyExternal/
 * applyExternalGraph/applyGraph 的重载三式 + animate 的公共方法族，以及入场目标的
 * id 差集与单条 Promise 的收口（永不 reject——所有失败路径 resolve + reason）。
 * 本模块零 DOM：门面（controller.ts）extends AnimationFacade，根态/尺寸源/驱动缝
 * 由子类提供（抽出守 400 行红线；ExternalGate/ExternalChangeSet 语义原样）。
 * 识别口径（05 §3）：基准=**吸收后**根态（含级联 prune），新增/退场按 id 集取差；
 * 保留型节点（子图占位/代理）与任一端挂它的机器边一律不进名单。 */
import type {
  AnimationResult,
  CanvasGraphState,
  DefSource,
  ExternalChangeSet,
  ExternalGraph,
  ViewportLimits,
} from '../kernel/index';
import { isReservedNode, nodesBounding } from '../kernel/index';
import type { ExternalGate } from './external-actions';
import type {
  AnimatedApplyOptions,
  AnimationDriver,
  EntryTargets,
  FlyPlan,
} from './controller-types';
import type { AnimationRun } from '../kernel/index';
import type { LiftSlot } from './lift-slot';

/** 入场目标差集（纯函数）：before/after=吸收后根态；矩形按派生尺寸并集。 */
export function entryTargets(
  before: CanvasGraphState,
  after: CanvasGraphState,
  source: DefSource,
): EntryTargets {
  const reserved = new Set<string>();
  for (const node of [...before.nodes, ...after.nodes]) {
    if (isReservedNode(node)) reserved.add(node.id);
  }
  const beforeNodes = new Set(before.nodes.map((node) => node.id));
  const afterNodes = new Set(after.nodes.map((node) => node.id));
  const beforeEdges = new Set(before.edges.map((edge) => edge.id));
  const afterEdges = new Set(after.edges.map((edge) => edge.id));
  const added = after.nodes.filter((node) => !beforeNodes.has(node.id) && !isReservedNode(node));
  const removed = before.nodes.filter((node) => !afterNodes.has(node.id) && !isReservedNode(node));
  const edges = after.edges.filter(
    (edge) => !beforeEdges.has(edge.id) && !machineEdge(edge, reserved),
  );
  const removedEdges = before.edges.filter(
    (edge) => !afterEdges.has(edge.id) && !machineEdge(edge, reserved),
  );
  const rect = added.length === 0 ? undefined : boundsOf(source, added);
  return {
    nodes: added.map((node) => node.id),
    edges: edges.map((edge) => edge.id),
    removedNodes: removed.map((node) => node.id),
    removedEdges: removedEdges.map((edge) => edge.id),
    rect,
  };
}

/** 机器边：任一端点是保留型节点（占位/代理）——不得入场。 */
function machineEdge(edge: { from: { nodeId: string }; to: { nodeId: string } }, ids: Set<string>) {
  return ids.has(edge.from.nodeId) || ids.has(edge.to.nodeId);
}

function boundsOf(source: DefSource, nodes: CanvasGraphState['nodes']) {
  const rect = nodesBounding(source, nodes);
  return {
    minX: rect.x,
    minY: rect.y,
    maxX: rect.x + rect.width,
    maxY: rect.y + rect.height,
  };
}

function isEmptyTargets(targets: EntryTargets): boolean {
  return (
    targets.nodes.length === 0 &&
    targets.edges.length === 0 &&
    targets.removedNodes.length === 0 &&
    targets.removedEdges.length === 0
  );
}

/** 单条 Promise 收口：signal 取消 → 就地 abort 本 run（不碰其他频道），resolve
 *  aborted；run 结束后摘监听（不留悬空 listener）。 */
function settleWithSignal(
  run: AnimationRun,
  signal: AbortSignal | undefined,
): Promise<AnimationResult> {
  if (signal === undefined) return run.finished;
  const onAbort = (): void => run.abort('aborted');
  if (signal.aborted) {
    onAbort();
    return run.finished;
  }
  signal.addEventListener('abort', onAbort, { once: true });
  return run.finished.finally(() => signal.removeEventListener('abort', onAbort));
}

/** 入场入口（05 §2）：空目标/已取消/无驱动层直接 instant；否则武装 run 并等它。 */
export function startEntry(
  driver: AnimationDriver | undefined,
  targets: EntryTargets,
  options: AnimatedApplyOptions,
): Promise<AnimationResult> {
  if (isEmptyTargets(targets)) return Promise.resolve({ completed: true, instant: true });
  if (options.signal?.aborted === true) {
    return Promise.resolve({ completed: false, reason: 'aborted' });
  }
  if (driver === undefined) return Promise.resolve({ completed: true, instant: true });
  const run = driver.entry(targets, options.animate === true ? {} : options.animate);
  return settleWithSignal(run, options.signal);
}

/** 飞行入口（05 §2）：无驱动层 instant；signal 同款收口。 */
export function startFly(
  driver: AnimationDriver | undefined,
  plan: FlyPlan,
  signal: AbortSignal | undefined,
): Promise<AnimationResult> {
  if (signal?.aborted === true) return Promise.resolve({ completed: false, reason: 'aborted' });
  if (driver === undefined) return Promise.resolve({ completed: true, instant: true });
  return settleWithSignal(driver.fly(plan), signal);
}

/** 触发面方法族（门面 extends；external 门/根态/尺寸源/驱动缝由子类提供）。 */
export abstract class AnimationFacade {
  protected abstract readonly external: ExternalGate;
  abstract readonly root: CanvasGraphState;
  abstract readonly limits: ViewportLimits;
  abstract animationDriver: AnimationDriver | undefined;
  abstract sizeSource(): DefSource;
  /** 抬升侧车（票 22；controller 构造）——lift 三方法的真源。 */
  protected abstract readonly liftSlot: LiftSlot;

  /** 视口缩放上下限的只读公共面（票 12，05 §2：镜头目标夹取用）。 */
  get viewportLimits(): ViewportLimits {
    return this.limits;
  }

  applyExternal(changes: ExternalChangeSet): void;
  applyExternal(
    changes: ExternalChangeSet,
    options: AnimatedApplyOptions,
  ): Promise<AnimationResult>;
  applyExternal(
    changes: ExternalChangeSet,
    options?: AnimatedApplyOptions,
  ): void | Promise<AnimationResult> {
    if (options === undefined) {
      this.external.apply(changes);
      return;
    }
    const before = this.root;
    this.external.apply(changes);
    const targets = entryTargets(before, this.root, this.sizeSource());
    return startEntry(this.animationDriver, targets, options);
  }

  applyExternalGraph(graph: ExternalGraph): void;
  applyExternalGraph(graph: ExternalGraph, options: AnimatedApplyOptions): Promise<AnimationResult>;
  applyExternalGraph(
    graph: ExternalGraph,
    options?: AnimatedApplyOptions,
  ): void | Promise<AnimationResult> {
    if (options === undefined) {
      this.external.applyGraph(graph);
      return;
    }
    const before = this.root;
    this.external.applyGraph(graph);
    const targets = entryTargets(before, this.root, this.sizeSource());
    return startEntry(this.animationDriver, targets, options);
  }

  applyGraph(graph: ExternalGraph): void;
  applyGraph(graph: ExternalGraph, options: AnimatedApplyOptions): Promise<AnimationResult>;
  applyGraph(
    graph: ExternalGraph,
    options?: AnimatedApplyOptions,
  ): void | Promise<AnimationResult> {
    return options === undefined
      ? this.applyExternalGraph(graph)
      : this.applyExternalGraph(graph, options);
  }

  animate(plan: FlyPlan, opts?: { signal?: AbortSignal }): Promise<AnimationResult> {
    return startFly(this.animationDriver, plan, opts?.signal);
  }

  /** 抬升查看（票 22，21 §7）：状态+开场 run 全归侧车；语义见 lift-slot.ts。 */
  lift(nodeId: string): Promise<AnimationResult> {
    return this.liftSlot.lift(nodeId);
  }

  /** 收起细节卡（立即清状态；退场淡出归视图层，不 await）。 */
  closeLift(): void {
    this.liftSlot.close();
  }

  /** 当前抬升节点（关闭开始时立即 undefined；退场窗口内 DOM 仍在）。 */
  getLiftedId(): string | undefined {
    return this.liftSlot.liftedId;
  }
}
