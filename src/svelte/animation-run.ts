/** 动画 run/帧调度核心（票 22 自 animation-driver 抽出守 400 行红线——驱动只留
 * 效果编排与频道表）：单频道 run（settle 幂等、清理前跑）与帧调度器（无 rAF
 * 环境回落 setTimeout——jsdom 非 pretendToBeVisual 也安全）。 */
import type {
  AnimationChannel,
  AnimationResult,
  AnimationResultReason,
  AnimationRun,
} from '../kernel/index';

/** 单频道 run：settle 幂等；清理函数在 settle 前跑（边终态写回/停帧/清 run 位），
 * 并收到收口结果——`aborted` 的末帧去留由清理方决定（抬升退场从这里淡出）。 */
export class ChannelRun implements AnimationRun {
  readonly finished: Promise<AnimationResult>;
  private resolveFinished!: (result: AnimationResult) => void;
  private settled = false;
  private result: AnimationResult | undefined;
  private cleanups: ((result: AnimationResult) => void)[] = [];

  constructor(readonly channel: AnimationChannel) {
    this.finished = new Promise((resolve) => {
      this.resolveFinished = resolve;
    });
  }

  get isSettled(): boolean {
    return this.settled;
  }

  onSettle(cleanup: (result: AnimationResult) => void): void {
    if (this.settled && this.result !== undefined) cleanup(this.result);
    else if (!this.settled) this.cleanups.push(cleanup);
  }

  settle(result: AnimationResult): void {
    if (this.settled) return;
    this.settled = true;
    this.result = result;
    for (const cleanup of this.cleanups.splice(0)) cleanup(result);
    this.resolveFinished(result);
  }

  abort(reason: AnimationResultReason): void {
    this.settle({ completed: false, reason });
  }
}

/** 帧调度（无 rAF 环境回落 setTimeout——jsdom 非 pretendToBeVisual 也安全）。 */
export class FrameClock {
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
