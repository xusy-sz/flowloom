/** 动画关档与减动探针（票 22 自 animation-driver 抽出——视图层退场时长与驱动
 * 入场/抬升共用同一判据）：`'none'` 恒关；`'system'` 只在调用时惰性读
 * `prefers-reduced-motion`（模块求值期读 matchMedia 在 jsdom 会崩——01 §3；
 * 假值/无实现=不减动）。 */
import type { AnimationMode } from '../kernel/index';

/** 系统减动探针（05 §6）：无 matchMedia/抛错 → false。 */
export function prefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

/** 关档判据：'none' 恒关；'system' 只在该次 probe 时点读系统减动。 */
export function gatedByMode(config: { mode: AnimationMode }): boolean {
  if (config.mode === 'none') return true;
  return config.mode === 'system' && prefersReducedMotion();
}
