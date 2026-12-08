/** 历史命令面（票 01 自 controller 抽出守 400 行红线——layout-actions/
 * subgraph-actions 先例）：undo/redo 查询与还原收口。快照提交仍归门面 mutate
 * （手势粒度语义不变）；本模块只吃 SnapshotStore 的既有四方法，后续历史时间线
 * （票 05 的 getHistory/jumpToHistory）在此扩面，不挤门面。 */
import type { CanvasGraphState, SnapshotStore } from '../kernel/index';

export interface HistoryHost {
  /** 快照栈（kernel SnapshotStore 单源——commit/rebase 仍门面收口）。 */
  readonly snapshots: SnapshotStore<CanvasGraphState>;
  /** 还原落图：root 替换+导航钳制+视图重取+选区修剪（零快照零通知）。 */
  restoreRoot(state: CanvasGraphState): void;
  /** 订阅通知（还原成功恰一次；栈空失败零通知——门面既有语义）。 */
  notify(): void;
}

export class HistoryCommands {
  constructor(private readonly host: HistoryHost) {}

  /** 撤销栈状态查询（纯转发 SnapshotStore）：栈空 false。 */
  canUndo(): boolean {
    return this.host.snapshots.canUndo();
  }

  /** 重做栈状态查询（纯转发 SnapshotStore）：无 redo 队列 false。 */
  canRedo(): boolean {
    return this.host.snapshots.canRedo();
  }

  /** 撤销一步：栈空 false 零状态变化零通知；成功=还原+恰一次通知（不落快照）。 */
  undo(): boolean {
    return this.restore(this.host.snapshots.undo());
  }

  /** 重做一步：语义同 undo（redo 队列空 false）。 */
  redo(): boolean {
    return this.restore(this.host.snapshots.redo());
  }

  /** 还原收口：undefined=空栈 no-op；还原落图归 host（导航/选区收场同源）。 */
  private restore(state: CanvasGraphState | undefined): boolean {
    if (state === undefined) return false;
    this.host.restoreRoot(state);
    this.host.notify();
    return true;
  }
}
