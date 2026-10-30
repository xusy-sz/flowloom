/** 渲染层动画驱动（票 12，吃 05 §2/§5/§6 与 21 §4）：`animationDriver` 单槽的
 * 实现体——频道注册（每频道至多一个 run，新的同频道 run 顶替旧 run 并 resolve
 * `superseded`；频道间并行）、入场/飞行两条效果、减动与关档的 instant 收口、
 * 单条 rAF 时间线（边生长 + 镜头共用一个时钟）。
 *
 * 分工：计划生成归 animation-plan.ts（时间线/次序/目标）；节点进场/退场走 Svelte
 * `transition:`（唯一能延后摘 DOM 的机制，参数由 `nodeTransitionParams` 在过渡开始
 * 那刻给出）；边生长/箭头/镜头走自有 rAF（animation-edge.ts / animation-camera.ts）。
 * `lift` 效果归 22——本驱动只出接口与占位（`noop`），不实现抬升视觉。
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
} from '../kernel/index';
import { resolveAnimationConfig } from '../kernel/index';
import type { AnimationDriver, EntryRunOptions, EntryTargets, FlyPlan } from './animation-types';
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
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

/** 减动探针（05 §6）：run 开始时惰性读——模块求值期读 matchMedia 在 jsdom 会崩
 * （01 §3）；假值/无实现=不减动。 */
function reducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

/** 关档（05 §6）：'none' 恒关；'system' 只在该次 run 开头探针。 */
function gatedByMode(config: { mode: string }): boolean {
  if (config.mode === 'none') return true;
  return config.mode === 'system' && reducedMotion();
}

/** 单频道 run：settle 幂等；清理函数在 settle 前跑（边终态写回/停帧/清 run 位）。 */
class ChannelRun implements AnimationRun {
  readonly finished: Promise<AnimationResult>;
  private resolveFinished!: (result: AnimationResult) => void;
  private settled = false;
  private cleanups: (() => void)[] = [];

  constructor(readonly channel: AnimationChannel) {
    this.finished = new Promise((resolve) => {
      this.resolveFinished = resolve;
    });
  }

  get isSettled(): boolean {
    return this.settled;
  }

  onSettle(cleanup: () => void): void {
    if (this.settled) cleanup();
    else this.cleanups.push(cleanup);
  }

  settle(result: AnimationResult): void {
    if (this.settled) return;
    this.settled = true;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.resolveFinished(result);
  }

  abort(reason: AnimationResultReason): void {
    this.settle({ completed: false, reason });
  }
}

/** 帧调度（无 rAF 环境回落 setTimeout——jsdom 非 pretendToBeVisual 也安全）。 */
class FrameClock {
  private handle: number | undefined;
  private usingRaf = false;

  schedule(step: () => void): void {
    const raf = globalThis.requestAnimationFrame;
    if (typeof raf === 'function') {
      this.usingRaf = true;
      this.handle = raf(() => step());
      return;
    }
    this.usingRaf = false;
    this.handle = setTimeout(step, 16) as unknown as number;
  }

  cancel(): void {
    if (this.handle === undefined) return;
    if (this.usingRaf) globalThis.cancelAnimationFrame?.(this.handle);
    else clearTimeout(this.handle);
    this.handle = undefined;
  }
}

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

  /** 抬升效果占位（22 实装；本票只保证接口在位）：无效效果 → noop，零状态变化。 */
  lift(): AnimationRun {
    return this.instant('lift', { completed: false, reason: 'noop' });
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

  private beginGraph(plan: GraphPlan): AnimationRun {
    const run = new ChannelRun('graph');
    this.runs.set('graph', run);
    this.activeEntry = plan.entry;
    const tracks = this.createTracks(plan);
    run.onSettle(() => this.closeRun(run, plan, tracks));
    this.scheduleFrames(run, plan, tracks);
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
