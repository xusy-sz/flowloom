/** CanvasView 的动画装配（票 12，read-only-view 先例）：创建渲染层驱动并把它的
 * 生命周期绑到视图——挂载时写 `controller.animationDriver`，卸载时（仅当槽里仍是
 * 自己）`abort('disposed')` 后清空（05 §6 / 21 §4：视图卸载 → 开场 run disposed；
 * 多视图共享 controller 时最后挂载者生效）。
 * props 全走 getter：`animation`/`edgeShape`/`edgeJump` 在 **run 开始时**读取并被
 * 该次 run 缓存——改配置只影响下一次（01 §1.1 的 Svelte 过渡语义对齐）。 */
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

/** $effect 接线：挂载写槽，返回清理面（卸载 abort('disposed') + 清槽）。 */
export function attachAnimationView(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
  config: () => AnimationConfig | undefined,
  look: () => AnimationLook,
): () => void {
  const driver = createAnimationDriver({
    controller,
    root,
    config,
    edgeShape: () => look().edgeShape,
    edgeJump: () => look().edgeJump === true,
    liftOptions: () => look().lift,
  });
  controller.animationDriver = driver;
  return () => {
    driver.abort('disposed');
    if (controller.animationDriver === driver) controller.animationDriver = undefined;
  };
}
