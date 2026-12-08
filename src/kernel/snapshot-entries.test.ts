import { describe, expect, it } from 'vitest';
import { createSnapshotStore } from './snapshot';

/** 只读条目与 goTo（票 05，spec §4.7）：线性时间序=undo 堆+当前+redo 堆（redo 反
 * 序呈现），索引 0=最旧、current=undo 堆长；goTo 等价连续 undo/redo、不提交。 */
describe('快照条目与 goTo', () => {
  it('entries：最旧→最新线性序，当前指针=undo 堆长', () => {
    const store = createSnapshotStore('s0');
    store.commit('s1');
    store.commit('s2');
    expect(store.entries()).toEqual([
      { index: 0, state: 's0', current: false },
      { index: 1, state: 's1', current: false },
      { index: 2, state: 's2', current: true },
    ]);
  });

  it('undo/redo 后条目序不变、current 随指针移动', () => {
    const store = createSnapshotStore('s0');
    store.commit('s1');
    store.commit('s2');
    store.undo();
    expect(store.entries().map((entry) => entry.current)).toEqual([false, true, false]);
    expect(store.entries()[1]?.state).toBe('s1');
    store.redo();
    expect(store.entries().map((entry) => entry.current)).toEqual([false, false, true]);
  });

  it('goTo 退档与连续 undo 等价（状态/两栈深度/current 同）', () => {
    const jumped = createSnapshotStore<number>(0);
    const replayed = createSnapshotStore<number>(0);
    for (const store of [jumped, replayed]) {
      store.commit(1);
      store.commit(2);
      store.commit(3);
    }
    expect(jumped.goTo(1)).toBe(true);
    expect(replayed.undo()).toBe(2);
    expect(replayed.undo()).toBe(1);
    expect(jumped.entries()).toEqual(replayed.entries());
    expect(jumped.canUndo()).toBe(replayed.canUndo());
    expect(jumped.canRedo()).toBe(replayed.canRedo());
  });

  it('goTo 进档与连续 redo 等价', () => {
    const jumped = createSnapshotStore<number>(0);
    const replayed = createSnapshotStore<number>(0);
    for (const store of [jumped, replayed]) {
      store.commit(1);
      store.commit(2);
      store.commit(3);
    }
    jumped.goTo(1);
    replayed.undo();
    replayed.undo();
    expect(jumped.goTo(3)).toBe(true);
    expect(replayed.redo()).toBe(2);
    expect(replayed.redo()).toBe(3);
    expect(jumped.entries()).toEqual(replayed.entries());
  });

  it('goTo 越界 false 零变化；当前索引 true 零变化', () => {
    const store = createSnapshotStore('s0');
    store.commit('s1');
    const before = store.entries();
    expect(store.goTo(-1)).toBe(false);
    expect(store.goTo(2)).toBe(false);
    expect(store.entries()).toEqual(before);
    expect(store.goTo(1)).toBe(true);
    expect(store.entries()).toEqual(before);
  });

  it('goTo 后 commit：截断未来（redo 作废，同 undo 后新提交语义）', () => {
    const store = createSnapshotStore('s0');
    store.commit('s1');
    store.commit('s2');
    store.goTo(1);
    store.commit('s9');
    expect(store.entries().map((entry) => entry.state)).toEqual(['s0', 's1', 's9']);
    expect(store.canRedo()).toBe(false);
    expect(store.undo()).toBe('s1');
    expect(store.undo()).toBe('s0');
  });

  it('rebase 后条目仍有效：逐张变换、序与栈长不变、goTo 落变换后状态', () => {
    const store = createSnapshotStore<number>(0);
    store.commit(1);
    store.commit(2);
    store.rebase((state) => state + 10);
    expect(store.entries().map((entry) => entry.state)).toEqual([10, 11, 12]);
    expect(store.entries()[2]?.current).toBe(true);
    expect(store.goTo(0)).toBe(true);
    expect(store.entries()[0]?.current).toBe(true);
    expect(store.canRedo()).toBe(true);
    expect(store.redo()).toBe(11);
  });

  it('limit 驱逐后条目仍从 0 连续编号、current=末位', () => {
    const store = createSnapshotStore(0, 2);
    store.commit(1);
    store.commit(2);
    store.commit(3);
    expect(store.entries()).toEqual([
      { index: 0, state: 1, current: false },
      { index: 1, state: 2, current: false },
      { index: 2, state: 3, current: true },
    ]);
  });
});
