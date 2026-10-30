/** 只读姿态的渲染层观察面（票 14，title-edit.svelte.ts / placement.svelte.ts 先例）：
 * CanvasView 的 prop 绑定语义 + controller 通知观察 + 翻转收场的渲染层半边。
 * - prop 语义（票 08 §1）：undefined=不表态、不碰槽；true/false=挂载/变更写槽；
 *   卸载或变回 undefined 复位 false。**不要与手调 controller.setReadOnly 混用**
 *  （同一槽两套写入语义，文档写明）。
 * - 翻转收场（§3）：搜索面板关闭、标题编辑器取消（不提交）、右键菜单由派发环
 *   settleReadOnly 静默关闭。controller.setReadOnly 的合并通知到达时此处收掉
 *   渲染层自有的两个浮层——不额外发通知（active 状态随同一次订阅刷新）。
 * - 视图状态（data-fl-read-only/chevron/供件 readOnly prop）读 active 反应式值。 */
import { onDestroy } from 'svelte';
import type { CanvasController } from './controller';
import type { NodePlacement } from './placement.svelte';
import type { TitleEdit } from './title-edit.svelte';

export interface ReadOnlyView {
  /** 当前只读姿态（$state 反应式——模板读取即订阅）。 */
  readonly active: boolean;
  /** prop 声明式绑定（在 $effect 中调用：prop 变更即重跑）。 */
  bindProp(readOnly: boolean | undefined): void;
  /** controller 订阅回调内调用（每次通知）：刷新反应式值+只读期收掉浮层。 */
  onNotify(): void;
}

export function createReadOnlyView(
  controller: CanvasController,
  place: NodePlacement,
  titleEdit: TitleEdit,
): ReadOnlyView {
  let active = $state(controller.isReadOnly());
  let declared = false;
  onDestroy(() => {
    if (declared) controller.setReadOnly(false); // 卸载复位（未表态过则不碰槽）
  });
  return {
    get active() {
      return active;
    },
    bindProp(readOnly: boolean | undefined) {
      if (readOnly === undefined) {
        if (!declared) return;
        declared = false;
        controller.setReadOnly(false);
        return;
      }
      declared = true;
      controller.setReadOnly(!!readOnly);
    },
    onNotify() {
      active = controller.isReadOnly();
      if (!active) return;
      place.closeSearch();
      titleEdit.cancel(); // 取消不提交（§3：改名框取消）
    },
  };
}
