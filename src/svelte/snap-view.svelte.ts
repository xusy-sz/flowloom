/** `CanvasView.snap` 的渲染层接线（票 08，read-only-view.svelte.ts 先例）：
 * prop 声明式写入 controller 内部配置槽；订阅 controller 通知刷新参考线镜像。
 * 缺省/undefined/false=关（写 undefined；卸载复位关闭——本槽无宿主手调语义，
 * 宿主入口只有 `snap` prop）。参考线在 controller 侧已按「仅拖动手势中」惰性
 * 守卫，空集时 SnapGuides 不渲染任何 DOM（缺省关零 DOM 变化）。
 * 票 09 的等间距标注复用同一条参考线镜像通道，无需改本模块。 */
import { onDestroy } from 'svelte';
import type { SnapGuide, SnapOptions } from '../kernel/index';
import type { CanvasController } from './controller';

export interface SnapView {
  /** 当前参考线（$state 反应式——模板读取即订阅）。 */
  readonly guides: readonly SnapGuide[];
  /** prop 声明式绑定（在 $effect 中调用：prop 变更即重跑）。 */
  bindProp(snap: boolean | SnapOptions | undefined): void;
}

export function createSnapView(controller: CanvasController): SnapView {
  let guides = $state<readonly SnapGuide[]>(controller.getSnapGuides());
  const off = controller.subscribe(() => {
    guides = controller.getSnapGuides();
  });
  onDestroy(() => {
    off();
    controller.setSnapOptions(undefined);
  });
  return {
    get guides() {
      return guides;
    },
    bindProp(snap) {
      controller.setSnapOptions(snap);
      guides = controller.getSnapGuides();
    },
  };
}
