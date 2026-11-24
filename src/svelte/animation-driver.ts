/** 渲染层动画驱动（票 12，吃 05 §2/§5/§6 与 21 §4）：`animationDriver` 单槽的
 * 实现体——频道注册（每频道至多一个 run，新的同频道 run 顶替旧 run 并 resolve
 * `superseded`；频道间并行）、入场/飞行两条效果、减动与关档的 instant 收口、
 * 单条 rAF 时间线（边生长 + 镜头共用一个时钟）。
 *
 * 分工：计划生成归 animation-plan.ts（时间线/次序/目标）；节点进场/退场走 Svelte
 * `transition:`（唯一能延后摘 DOM 的机制，参数由 `nodeTransitionParams` 在过渡开始
 * 那刻给出）；边生长/箭头/镜头走自有 rAF（animation-edge.ts / animation-camera.ts）。
 * `lift` 频道由本驱动的 `openLift()`/`lift()` 实装（票 22：flip/grow/center 开场帧；
 * 退场淡出归视图层 LiftOverlay）。
 *
 * 收口（永不 reject）：正常到终点 `{completed:true}`（镜头被接管 +
 * `cameraInterrupted:true`）；同频道顶替 `superseded`；signal/手动 abort
 * `aborted`；视图卸载 `disposed`；关档/减动/空目标 instant。run 结束/中断时撤净
 * 边的 `d` 覆写与箭头 inline opacity（host focus/dim CSS 不被压过）。 */
import type {
  AnimationChannel,
  AnimationResult,
  AnimationResultReason,
  AnimationRun,
  CanvasNode,
  LiftRunRequest,
} from '../kernel/index';
import { ANIM_EASING, resolveAnimationConfig } from '../kernel/index';
import type { AnimationDriver, EntryRunOptions, EntryTargets, FlyPlan } from './animation-types';
import {
  clampLiftStart,
  liftCardGeometry,
  liftContentSize,
  liftNodeScreenRect,
  liftOpacityOf,
  liftStartDescriptor,
  liftTransformOf,
} from './lift-geometry';
import { resolveLiftOptions } from './lift-props';
import { gatedByMode } from './motion-gate';
import { ChannelRun, FrameClock } from './animation-run';
import { createCameraTrack, type CameraTrack } from './animation-camera';
import { createEdgeGrowth, type EdgeGrowth } from './animation-edge';
import type { NodeTransitionParams } from './animation-props';
import {
  entryNodeParams,
  flyTarget,
  graphEnd,
  now,
  outOnly,
  planEntry,
  planFly,
  type AnimationDriverHost,
  type EntryState,
  type GraphPlan,
} from './animation-plan';

export type { AnimationDriverHost } from './animation-plan';

/** 渲染层驱动公共面（driver 缝 + 渲染层内部读取面）。 */
export interface RendererAnimationDriver extends AnimationDriver {
  /** 节点过渡参数（CanvasNodes 的 params thunk 在过渡开始那刻调用）。 */
  nodeTransitionParams(nodeId: string): NodeTransitionParams;
  /** 运行中钉住名单（票 15 视口剔除消费）：当前 graph run 的新增+退场节点 id。 */
  pinnedNodeIds(): ReadonlySet<string>;
  /** 运行中钉住边名单（票 15 视口剔除消费）：当前 graph run 的新增+退场边 id——
   * 入场边生长要写 `[data-fl-edge]` 的 d 串，离屏也必须挂载。 */
  pinnedEdgeIds(): ReadonlySet<string>;
  /** 频道当前 run（票 22 lift 换卡时判在途用；无则 undefined）。 */
  runOf(channel: AnimationChannel): AnimationRun | undefined;
  /** 抬升开场（票 22，controller 侧车经可选方法读取）：按视图 lift 选项与当前镜头
   * 构图并起 lift 频道 run；lift 关档/无配置 → instant（不刷 DOM）。 */
  openLift(node: CanvasNode): AnimationRun;
  /** run 变更订阅（票 15 剔除消费）：run 起与 settle 各通知一次；instant 不入表不通知。
   * 返回退订面。 */
  subscribeRuns(listener: () => void): () => void;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

/** 纯退场批的退场窗口（无一视觉轨道 → run instant，但 out 腿仍要拿到时长）。
 * 只在过渡启动这一拍需要（params thunk 在 flush 里求值）；按 exitDuration 后弃。 */
interface RemovalWindow {
  ids: ReadonlySet<string>;
  duration: number;
  timer: ReturnType<typeof setTimeout>;
}

interface Tracks {
  edge?: EdgeGrowth;
  camera?: CameraTrack;
}

class AnimationDriverImpl implements RendererAnimationDriver {
  private readonly runs = new Map<AnimationChannel, ChannelRun>();
  private readonly clock = new FrameClock();
  /** 抬升轨独立时钟（与 graph 轨并行互不取消——频道间并行的调度面）。 */
  private readonly liftClock = new FrameClock();
  private readonly runListeners = new Set<() => void>();
  private activeEntry: EntryState | undefined;
  private removalWindow: RemovalWindow | undefined;

  constructor(private readonly host: AnimationDriverHost) {}

  entry(targets: EntryTargets, options: EntryRunOptions): AnimationRun {
    this.settleCurrent('graph', 'superseded');
    this.clearRemovalWindow();
    const config = resolveAnimationConfig(this.host.config());
    if (gatedByMode(config)) return this.instant('graph', { completed: true, instant: true });
    const plan = planEntry(this.host, targets, config, options);
    if (plan === undefined) {
      if (targets.removedNodes.length > 0 && config.node.exitDuration > 0) {
        this.holdRemoval(targets.removedNodes, config.node.exitDuration);
      }
      return this.instant('graph', { completed: true, instant: true });
    }
    return this.beginGraph(plan);
  }

  fly(plan: FlyPlan): AnimationRun {
    this.settleCurrent('graph', 'superseded');
    const config = resolveAnimationConfig(this.host.config());
    const target = flyTarget(this.host, plan, config);
    if (target === undefined) return this.instant('graph', { completed: true, instant: true });
    const duration = plan.duration ?? config.camera.focusDuration;
    if (gatedByMode(config) || duration <= 0) {
      this.host.controller.setViewport({ ...target }); // 关档的飞行=落终态（导航不失效）
      return this.instant('graph', { completed: true, instant: true });
    }
    return this.beginGraph(
      planFly(this.host, config, { to: target, duration, easing: plan.easing }),
    );
  }

  /** 抬升开场构图（票 22）：lift 关档 → instant；否则按当前镜头/视图尺寸/内容
   * 比例算 from/to 并起 lift 频道 run（配置在起点读——改配置只影响下一次）。 */
  openLift(node: CanvasNode): AnimationRun {
    const option = this.host.liftOptions?.();
    if (option === undefined || option === false) {
      return this.instant('lift', { completed: true, instant: true });
    }
    const controller = this.host.controller;
    const graph = controller.getState();
    const source = { registry: controller.registry, subgraphs: graph.subgraphs };
    const viewSize = controller.viewSize.get() ?? { width: 0, height: 0 };
    const options = resolveLiftOptions(option);
    const to = liftCardGeometry(liftContentSize(source, node), viewSize, options).card;
    const from = clampLiftStart(
      liftNodeScreenRect(source, controller.getViewport(), node),
      viewSize,
    );
    const config = resolveAnimationConfig(this.host.config()).lift;
    return this.lift({ nodeId: node.id, from, to, viewSize, config });
  }

  /** 抬升开场 run（票 22，21 §4）：卡片刻度由 request 给出；rAF 逐帧写卡片 inline
   * transform/opacity（与背板淡入）。completed/superseded/disposed 撤净 inline 覆写；
   * `aborted` 保留末帧——视图层退场窗口从当前视觉淡出（21 §4）。 */
  lift(request: LiftRunRequest): AnimationRun {
    this.settleCurrent('lift', 'superseded');
    const hostConfig = resolveAnimationConfig(this.host.config());
    if (gatedByMode(hostConfig) || request.config.duration <= 0) {
      return this.instant('lift', { completed: true, instant: true });
    }
    const run = new ChannelRun('lift');
    this.runs.set('lift', run);
    this.notifyRuns();
    const card = this.liftElement('[data-fl-lift]');
    const backdrop = this.liftElement('[data-fl-lift-backdrop]');
    const start = liftStartDescriptor({
      shape: request.config.shape,
      from: request.from,
      to: request.to,
      viewSize: request.viewSize,
      fromScale: request.config.fromScale,
    });
    const startTime = now();
    applyLiftFrame(card(), backdrop(), start, 0);
    run.onSettle((result) => {
      this.liftClock.cancel();
      if (result.reason !== 'aborted') clearLiftFrame(card(), backdrop());
      if (this.runs.get('lift') === run) this.runs.delete('lift');
      this.notifyRuns();
    });
    const step = (): void => {
      if (run.isSettled) return;
      const elapsed = now() - startTime;
      const progress = Math.min(1, elapsed / request.config.duration);
      applyLiftFrame(card(), backdrop(), start, ANIM_EASING[request.config.easing](progress));
      if (progress >= 1) {
        run.settle({ completed: true });
        return;
      }
      this.liftClock.schedule(step);
    };
    this.liftClock.schedule(step);
    return run;
  }

  abort(reason: AnimationResultReason, channel?: AnimationChannel): void {
    if (channel !== undefined) {
      this.settleCurrent(channel, reason);
      return;
    }
    for (const run of [...this.runs.values()]) run.settle({ completed: false, reason });
    this.runs.clear();
    this.clearRemovalWindow();
  }

  nodeTransitionParams(nodeId: string): NodeTransitionParams {
    const state = this.activeEntry;
    if (state !== undefined) return entryNodeParams(state, nodeId, now());
    const pending = this.removalWindow;
    return outOnly(pending !== undefined && pending.ids.has(nodeId) ? pending.duration : 0);
  }

  pinnedNodeIds(): ReadonlySet<string> {
    return this.activeEntry?.pinned ?? EMPTY_IDS;
  }

  pinnedEdgeIds(): ReadonlySet<string> {
    return this.activeEntry?.pinnedEdges ?? EMPTY_IDS;
  }

  runOf(channel: AnimationChannel): AnimationRun | undefined {
    return this.runs.get(channel);
  }

  subscribeRuns(listener: () => void): () => void {
    this.runListeners.add(listener);
    return () => {
      this.runListeners.delete(listener);
    };
  }

  private beginGraph(plan: GraphPlan): AnimationRun {
    const run = new ChannelRun('graph');
    this.runs.set('graph', run);
    this.activeEntry = plan.entry;
    const tracks = this.createTracks(plan);
    run.onSettle(() => this.closeRun(run, plan, tracks));
    this.scheduleFrames(run, plan, tracks);
    this.notifyRuns();
    return run;
  }

  private createTracks(plan: GraphPlan): Tracks {
    const entry = plan.entry;
    const edge =
      entry !== undefined && plan.edgeIds.length > 0
        ? createEdgeGrowth({
            ids: plan.edgeIds,
            config: plan.config,
            start: entry.timeline.edgeStart,
            mode: plan.edgeMode,
            host: {
              root: this.host.root,
              controller: this.host.controller,
              edgeShape: this.host.edgeShape,
            },
          })
        : undefined;
    const camera =
      plan.camera === undefined ? undefined : createCameraTrack(this.host.controller, plan.camera);
    return { edge, camera };
  }

  private scheduleFrames(run: ChannelRun, plan: GraphPlan, tracks: Tracks): void {
    const step = (): void => {
      if (run.isSettled) return;
      const elapsed = now() - plan.startTime;
      tracks.edge?.update(elapsed);
      tracks.camera?.update(elapsed);
      if (elapsed >= graphEnd(plan, tracks.camera)) {
        run.settle(
          tracks.camera?.interrupted === true
            ? { completed: true, cameraInterrupted: true }
            : { completed: true },
        );
        return;
      }
      this.clock.schedule(step);
    };
    this.clock.schedule(step);
  }

  private closeRun(run: ChannelRun, plan: GraphPlan, tracks: Tracks): void {
    this.clock.cancel();
    tracks.edge?.finish();
    if (this.activeEntry === plan.entry) this.activeEntry = undefined;
    if (this.runs.get('graph') === run) this.runs.delete('graph');
    this.notifyRuns();
  }

  /** run 起/落通知（票 15 剔除消费）：钉住集随 run 结束即时失效，剔除派生面重算。 */
  private notifyRuns(): void {
    for (const listener of [...this.runListeners]) listener();
  }

  private settleCurrent(channel: AnimationChannel, reason: AnimationResultReason): void {
    const run = this.runs.get(channel);
    if (run !== undefined) run.settle({ completed: false, reason });
  }

  private instant(channel: AnimationChannel, result: AnimationResult): AnimationRun {
    const run = new ChannelRun(channel);
    run.settle(result);
    return run;
  }

  /** 卡片/背板元素惰性取（首帧前 Svelte 已冲刷；取不到=null，退场窗口删除后不写）。 */
  private liftElement(selector: string): () => HTMLElement | null {
    let cached: HTMLElement | null = null;
    return () => {
      cached ??= this.host.root()?.querySelector<HTMLElement>(selector) ?? null;
      return cached;
    };
  }

  private clearRemovalWindow(): void {
    if (this.removalWindow === undefined) return;
    clearTimeout(this.removalWindow.timer);
    this.removalWindow = undefined;
  }

  private holdRemoval(ids: readonly string[], duration: number): void {
    this.clearRemovalWindow();
    const timer = setTimeout(() => {
      if (this.removalWindow?.timer === timer) this.removalWindow = undefined;
    }, duration + 50);
    this.removalWindow = { ids: new Set(ids), duration, timer };
  }
}

/** 抬升帧写入（DOM）：卡片 transform/opacity + 背板 opacity；null=元素未挂载。 */
function applyLiftFrame(
  card: HTMLElement | null,
  backdrop: HTMLElement | null,
  start: ReturnType<typeof liftStartDescriptor>,
  progress: number,
): void {
  if (card !== null) {
    card.style.transformOrigin = start.origin;
    card.style.transform = liftTransformOf(start, progress);
    card.style.opacity = String(liftOpacityOf(start, progress));
  }
  if (backdrop !== null) backdrop.style.opacity = String(Math.min(1, Math.max(0, progress)));
}

/** 终态/中断撤净 inline 覆写（宿主 focus/dim CSS 不被压过——边覆写同款纪律）。 */
function clearLiftFrame(card: HTMLElement | null, backdrop: HTMLElement | null): void {
  if (card !== null) {
    card.style.transform = '';
    card.style.transformOrigin = '';
    card.style.opacity = '';
  }
  if (backdrop !== null) backdrop.style.opacity = '';
}

/** 工厂（CanvasView 挂载面）：host 的 props getter 在每次 run 起点读取。 */
export function createAnimationDriver(host: AnimationDriverHost): RendererAnimationDriver {
  return new AnimationDriverImpl(host);
}

/** 节点过渡参数读取（CanvasNodes 用）：从 controller 驱动缝惰性取——无驱动层/
 * 非本驱动实现 → 零参数（DOM 与无动画时逐字相同）。 */
export function nodeTransitionParamsOf(
  controller: AnimationDriverHost['controller'],
  nodeId: string,
): NodeTransitionParams {
  const driver = controller.animationDriver as Partial<RendererAnimationDriver> | undefined;
  return driver?.nodeTransitionParams?.(nodeId) ?? outOnly(0);
}
