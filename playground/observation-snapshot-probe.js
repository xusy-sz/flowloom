/** 观察窗验收页（票 17）·快照栈深探针（宿主取证面）：公共 controller 面只有
 * `canUndo()/canRedo()` 布尔，没有「栈长」读数；验收句要证明 `applyExternal`
 * 零快照、`stackNodes` 恰一张，故在宿主侧包装 `controller.snapshots.commit`
 * 计数。这是实现面字段的只读取证，不参与页面行为（库不承诺该字段形状）；计数
 * 在无 undo/redo 上限驱逐的页面里等于 undo 栈长。 */
export function createSnapshotProbe(controller) {
  const store = controller.snapshots;
  const available = store !== undefined && typeof store.commit === 'function';
  let commits = 0;
  if (available) {
    const original = store.commit.bind(store);
    store.commit = (state) => {
      commits += 1;
      original(state);
    };
  }
  return {
    available,
    commits: () => commits,
    canUndo: () => controller.canUndo(),
  };
}
