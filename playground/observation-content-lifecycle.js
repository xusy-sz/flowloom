/** 观察窗验收页（票 17）·内容组件挂载计数（宿主人肉读数，非库面）：抬升卡的
 * 内容组件是「第二次挂载」，验收要证明反复开/关后挂/卸 1:1、DOM 不回基线以外。
 * 计数在内容组件 onMount/onDestroy 里累加；画布剔除/换档同样会走这里。 */
const counters = { mounted: 0, unmounted: 0 };

export function contentMounted() {
  counters.mounted += 1;
}

export function contentUnmounted() {
  counters.unmounted += 1;
}

export function contentLifecycle() {
  return { mounted: counters.mounted, unmounted: counters.unmounted };
}
