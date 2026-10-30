/** 抬升侧车（票 22，read-only-slot.ts 先例）：controller 实例上的被动声明面——
 * **真源住门面**（不是图数据）：`liftedId` + 开场 run 句柄。旁挂纪律：不进
 * `node.data` / undo / `semanticHash` / UI 格式 / 导出、恒不落快照、不被
 * `applyExternal` 整包替换冲掉（节点不存在/切容器才清）；写入只在开/关/切换/失效
 * 清场上经 controller.subscribe 各恰一次，同值不通知。
 *
 * 语义（21 §4/§7）：有效 lift = 当前容器内、非保留型、`chrome:'content'` 节点；
 * 无效 → `{completed:false, reason:'noop'}` 零状态变化零通知。开卡只在关→开时起
 * 开场 run；开着时切节点=瞬时换内容（无 FLIP）且旧开场 run `superseded`；重激活
 * 同一节点 no-op（在途返回其 finished，否则 instant）。`close()` 立即清侧车并
 * `aborted` 在途 run（退场动画归视图层，不在本槽）。节点消亡/切容器 → `reconcile`
 * 清场 + `aborted`（通知并进触发它的那一次 controller 通知）。 */
import type {
  AnimationResult,
  AnimationResultReason,
  AnimationRun,
  CanvasGraphState,
  CanvasNode,
  DefSource,
} from '../kernel/index';
import { isReservedNode, nodeChrome } from '../kernel/index';
import type { AnimationDriver } from './controller-types';

/** 开场 run 返回的 instant 收口（关档/无驱动/无 lift 视图面）。 */
const INSTANT: AnimationResult = { completed: true, instant: true };
/** 无效 lift 的 noop 收口（零状态变化零通知）。 */
const NOOP: AnimationResult = { completed: false, reason: 'noop' };

/** 渲染层驱动的抬升开场缝（driver 实现体内部面；openLift 非公共 AnimationDriver
 * 方法——只有本槽按可选方法读取，测试假驱动同形）。 */
export interface LiftRunStarter {
  openLift(node: CanvasNode): AnimationRun;
}

export interface LiftSlotDeps {
  /** 当前容器视图（有效性判据的镜头；容器切换后旧节点自然不在其中）。 */
  view(): CanvasGraphState;
  /** 派生 chrome 判定的词表源。 */
  source(): DefSource;
  /** 动画驱动缝（视图挂载者；缺位=instant）。 */
  driver(): AnimationDriver | undefined;
  /** controller 通知单点（开/关/切换各一次；失效清场由触发通知收口）。 */
  notify(): void;
}

export class LiftSlot {
  private lifted: string | undefined;
  private run: AnimationRun | undefined;
  private pending = false;

  constructor(private readonly deps: LiftSlotDeps) {}

  get liftedId(): string | undefined {
    return this.lifted;
  }

  lift(nodeId: string): Promise<AnimationResult> {
    const node = this.deps.view().nodes.find((candidate) => candidate.id === nodeId);
    if (node === undefined || !liftable(this.deps.source(), node)) return Promise.resolve(NOOP);
    if (this.lifted === nodeId) return this.repeat();
    return this.open(nodeId, node);
  }

  /** 收起：立即清侧车（退场窗口归视图层），在途开场 run `aborted`；已关 no-op。 */
  close(): void {
    if (this.lifted === undefined) return;
    this.lifted = undefined;
    this.abort('aborted');
    this.deps.notify();
  }

  /** 失效清场（节点删除/切容器/undo 移除）：节点不存在或不再可抬升 → 清侧车 +
   * 在途 run `aborted`；通知归触发本次变更的 controller 通知（不另发）。 */
  reconcile(): void {
    if (this.lifted === undefined) return;
    const node = this.deps.view().nodes.find((candidate) => candidate.id === this.lifted);
    if (node !== undefined && liftable(this.deps.source(), node)) return;
    this.lifted = undefined;
    this.abort('aborted');
  }

  /** 重激活同一节点 no-op：在途开场 run 的 finished，已终态 instant。 */
  private repeat(): Promise<AnimationResult> {
    return this.pending && this.run !== undefined ? this.run.finished : Promise.resolve(INSTANT);
  }

  /** 开卡/切节点：切节点顶替旧开场 run（superseded）且不起新 run（瞬时换内容）。 */
  private open(nodeId: string, node: CanvasNode): Promise<AnimationResult> {
    const previous = this.pending ? this.run : undefined;
    const switching = this.lifted !== undefined;
    this.lifted = nodeId;
    previous?.abort('superseded');
    const started = switching ? undefined : this.start(node);
    this.deps.notify();
    return started?.finished ?? Promise.resolve(INSTANT);
  }

  private start(node: CanvasNode): AnimationRun | undefined {
    const driver = this.deps.driver() as Partial<LiftRunStarter> | undefined;
    const run = driver?.openLift?.(node);
    if (run === undefined) return undefined;
    this.run = run;
    this.pending = true;
    void run.finished.then(() => {
      if (this.run !== run) return;
      this.run = undefined;
      this.pending = false;
    });
    return run;
  }

  private abort(reason: AnimationResultReason): void {
    const run = this.run;
    this.run = undefined;
    this.pending = false;
    run?.abort(reason);
  }
}

/** 可抬升判据：非保留型 + content 档（与渲染/分派同一词表源）。 */
function liftable(source: DefSource, node: CanvasNode): boolean {
  return !isReservedNode(node) && nodeChrome(source, node) === 'content';
}
