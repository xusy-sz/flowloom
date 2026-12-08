/** 历史命令面（票 01 自 controller 抽出守 400 行红线——layout-actions/
 * subgraph-actions 先例）：undo/redo 查询与还原收口。快照提交仍归门面 mutate
 * （手势粒度语义不变）；本模块只吃 SnapshotStore 既有四方法，票 05 历史时间线
 * （getHistory/jumpToHistory）在此扩面，不挤门面。 */
import type { CanvasGraphState, ChangeDescriptor, SnapshotStore } from '../kernel/index';
import { createGraph, describeChange } from '../kernel/index';

/** 时间线条目（票 05，spec §4.7）：只读描述，**不含图快照**——label 在读取时由
 * 相邻快照差分算出（提交点不传名字，外部写入 rebase 后自动重算）。index 自 0
 * （最旧）连续编号；current=当前指针所在格。 */
export interface HistoryEntry {
  readonly index: number;
  readonly label: ChangeDescriptor;
  readonly current: boolean;
}

/** 首格无前驱：空图→首态差分（预置图=初始内容；空图得 data 0 哨兵）。
 * 模块级常量零分配——describeChange 纯只读，不持有图值。 */
const EMPTY_GRAPH: CanvasGraphState = createGraph();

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

  /** 时间线只读快照（票 05）：逐格标签=前驱→本格 diff（首格对空图）——读取时
   * 现算，故外部 rebase 后描述的是真实差异；输出永不挟图快照。 */
  getHistory(): readonly HistoryEntry[] {
    const history: HistoryEntry[] = [];
    let previous = EMPTY_GRAPH;
    for (const entry of this.host.snapshots.entries()) {
      history.push({
        index: entry.index,
        label: describeChange(previous, entry.state),
        current: entry.current,
      });
      previous = entry.state;
    }
    return history;
  }

  /** 跳转任意历史格（票 05，spec §4.7）：先取目标格（同格 true 零通知），再由
   * SnapshotStore.goTo 移动指针——不提交、不清 redo，终态与连续 undo/redo 等价。
   * 越界 false 零状态零通知；成功=还原落图+恰一次通知（undo/redo 同款收口）。 */
  jumpToHistory(index: number): boolean {
    const target = this.host.snapshots.entries()[index];
    if (target === undefined || !this.host.snapshots.goTo(index)) return false;
    if (target.current) return true;
    this.host.restoreRoot(target.state);
    this.host.notify();
    return true;
  }

  /** 还原收口：undefined=空栈 no-op；还原落图归 host（导航/选区收场同源）。 */
  private restore(state: CanvasGraphState | undefined): boolean {
    if (state === undefined) return false;
    this.host.restoreRoot(state);
    this.host.notify();
    return true;
  }
}
