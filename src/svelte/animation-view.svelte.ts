/** CanvasView 的动画装配（票 12，read-only-view 先例）：创建渲染层驱动并把它的
 * 生命周期绑到视图——挂载时写 `controller.animationDriver`，卸载时（仅当槽里仍是
 * 自己）`abort('disposed')` 后清空（05 §6 / 21 §4：视图卸载 → 开场 run disposed；
 * 多视图共享 controller 时最后挂载者生效）。
 * props 全走 getter：`animation`/`edgeShape`/`edgeJump` 在 **run 开始时**读取并被
 * 该次 run 缓存——改配置只影响下一次（01 §1.1 的 Svelte 过渡语义对齐）。
 * 票 15 复核：驱动 run 起/落经 `subscribeRuns` 递增 `$state` 代次（`runEpoch`）——
 * 剔除派生面据此在 settle 当拍重算释放 pin（不等下一次平移/缩放/图变）。 */
import type { AnimationConfig, EdgeShape } from '../kernel/index';
import type { LiftProp } from './lift-props';
import type { CanvasController } from './controller';
import { createAnimationDriver } from './animation-driver';

/** 边形状与抬升选项的渲染侧读数（run 起点读一次）。 */
export interface AnimationLook {
  edgeShape: EdgeShape | undefined;
  edgeJump: boolean | undefined;
  lift: LiftProp | undefined;
}

/** 动画 run 代次读面（CanvasView 传给剔除派生面；run 起/落递增）。 */
export interface AnimationRunEpoch {
  readonly value: number;
}

/** 挂驱动 + 订阅 run 变更（$effect 在组件初始化期调用——返回代次读面）。 */
export function createAnimationView(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
  config: () => AnimationConfig | undefined,
  look: () => AnimationLook,
): AnimationRunEpoch {
  const epoch = $state({ value: 0 });
  $effect(() => {
    const driver = createAnimationDriver({
      controller,
      root,
      config,
      edgeShape: () => look().edgeShape,
      edgeJump: () => look().edgeJump === true,
      liftOptions: () => look().lift,
    });
    controller.animationDriver = driver;
    const offRuns = driver.subscribeRuns(() => {
      epoch.value += 1;
    });
    return () => {
      offRuns();
      driver.abort('disposed');
      if (controller.animationDriver === driver) controller.animationDriver = undefined;
    };
  });
  return {
    get value() {
      return epoch.value;
    },
  };
}
