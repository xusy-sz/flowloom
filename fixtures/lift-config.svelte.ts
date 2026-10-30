/** 抬升选项反应式袋（票 22 测试夹具）：`.svelte.ts` 里 `$state` 供 harness 更新
 * CanvasView 的 `lift` prop（Svelte 5 mount 不回传 $set——父组件 holder 是正路）。 */
import type { LiftProp } from '../src/svelte/lift-props';

export interface LiftConfigBag {
  readonly value: LiftProp;
  set(next: LiftProp): void;
}

export function createLiftConfig(initial: LiftProp): LiftConfigBag {
  let lift = $state<LiftProp>(initial);
  return {
    get value() {
      return lift;
    },
    set(next: LiftProp) {
      lift = next;
    },
  };
}
