/** 快照式 undo/redo 双队列（ComfyUI changeTracker ~700 行教训的单件吸收——底稿 §4）：
 * 值快照 + 引用结构共享（配合 graph.ts 不可变操作，快照零拷贝成本），
 * undo/redo 各一队列、commit 清空 redo、limit 驱逐最旧。票 05 增只读时间线条目与
 * 指针跳转（entries/goTo）——实现拆模块级 helpers 守函数行数红线，工厂只装闭包。 */
export interface SnapshotEntry<T> {
  readonly index: number;
  readonly state: T;
  readonly current: boolean;
}

export interface SnapshotStore<T> {
  /** 提交新状态（与当前同引用则忽略）；redo 队列作废。 */
  commit(state: T): void;
  /** 回退到上一状态；已在队头返回 undefined（调用方保持现状）。 */
  undo(): T | undefined;
  /** 重做到下一状态；已在队尾返回 undefined。 */
  redo(): T | undefined;
  /** 栈再锚（票 34 快照重洗）：undo/redo 两堆与当前值逐张施加同一纯变换——外部
   * 摄入补拍用（外部变化恒不占历史格，但每张历史格补进同一变化使撤销/重做后外部
   * 变化恒存活、撤销严格只回退用户操作）。栈长与顺序不变、redo 不清空；变换同引用
   * 返回则该张不动（补拍静默零成本）。 */
  rebase(transform: (state: T) => T): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** 只读时间线（票 05）：`[undo 堆…, 当前, redo 堆反序…]`——索引 0=最旧、末位=
   * 最新，current=当前指针。redo 堆自顶向下反序呈现，使连续 undo/redo 与索引
   * 单调移动同构。每次读取新建数组，条目值即快照引用。 */
  entries(): readonly SnapshotEntry<T>[];
  /** 指针对齐任意历史格（票 05，spec §4.7）：只移动当前位置，不 commit、不清 redo
   * ——与连续 undo/redo 终态及两栈深度完全等价；同索引 true 零变化；越界（含非
   * 整数）false 零变化。rebase 后索引与顺序照常有效（条目由两堆现算）。 */
  goTo(index: number): boolean;
}

/** 内部可变栈形（工厂闭包单实例——helpers 分离守函数行数红线）。 */
interface StoreState<T> {
  current: T;
  undoStack: T[];
  redoStack: T[];
  limit: number;
}

export function createSnapshotStore<T>(initial: T, limit = 100): SnapshotStore<T> {
  const state: StoreState<T> = { current: initial, undoStack: [], redoStack: [], limit };
  return {
    commit: (next: T) => commitState(state, next),
    undo: () => undoState(state),
    redo: () => redoState(state),
    rebase: (transform) => rebaseState(state, transform),
    canUndo: () => state.undoStack.length > 0,
    canRedo: () => state.redoStack.length > 0,
    entries: () => entriesOf(state),
    goTo: (index) => goToIndex(state, index),
  };
}

function commitState<T>(state: StoreState<T>, next: T): void {
  if (next === state.current) return;
  state.undoStack.push(state.current);
  if (state.undoStack.length > state.limit) {
    state.undoStack = state.undoStack.slice(-state.limit);
  }
  state.redoStack = [];
  state.current = next;
}

function undoState<T>(state: StoreState<T>): T | undefined {
  const prev = state.undoStack.pop();
  if (prev === undefined) return undefined;
  state.redoStack.push(state.current);
  state.current = prev;
  return prev;
}

function redoState<T>(state: StoreState<T>): T | undefined {
  const next = state.redoStack.pop();
  if (next === undefined) return undefined;
  state.undoStack.push(state.current);
  state.current = next;
  return next;
}

function rebaseState<T>(state: StoreState<T>, transform: (value: T) => T): void {
  state.undoStack = state.undoStack.map(transform);
  state.redoStack = state.redoStack.map(transform);
  state.current = transform(state.current);
}

function entriesOf<T>(state: StoreState<T>): readonly SnapshotEntry<T>[] {
  const timeline = [...state.undoStack, state.current, ...state.redoStack.slice().reverse()];
  const pointer = state.undoStack.length;
  return timeline.map((value, index) => ({ index, state: value, current: index === pointer }));
}

function goToIndex<T>(state: StoreState<T>, index: number): boolean {
  const last = state.undoStack.length + state.redoStack.length;
  if (!Number.isInteger(index) || index < 0 || index > last) return false;
  while (state.undoStack.length > index) {
    state.redoStack.push(state.current);
    state.current = state.undoStack.pop() as T;
  }
  while (state.undoStack.length < index) {
    state.undoStack.push(state.current);
    state.current = state.redoStack.pop() as T;
  }
  return true;
}
