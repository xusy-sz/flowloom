/** `CanvasView.input` 的声明式槽绑定（票 02，read-only-view.svelte.ts 先例）：
 * prop 语义=undefined 不表态、不碰槽；给定项写入 condition；变更即更新；卸载或
 * 变回 undefined 恢复**挂载前**的条件值（不是硬复位——不冲掉宿主手调）。
 * 本票只有 `keyboard.tabTraversal` → `tabTraversal` 条件一个槽；条件关=默认
 * Tab/Shift+Tab 两条绑定不参与 match（绑定仍在表里），宿主无 condition 的 Tab
 * 绑定与 executeCommand 不受影响。 */
import { onDestroy } from 'svelte';
import { TAB_TRAVERSAL_CONDITION } from '../kernel/index';
import type { CommandActions } from './command-actions';
import type { CanvasInput } from './input-props';

export interface InputView {
  /** prop 声明式绑定（在 $effect 中调用：prop 变更即重跑）。 */
  bindProp(input: CanvasInput | undefined): void;
}

/** 命令面只需条件读写两法（门面无头可测，controller.commands 同形）。 */
type ConditionCommands = Pick<CommandActions, 'setCondition' | 'isConditionEnabled'>;

export function createInputView(commands: ConditionCommands): InputView {
  // 挂载前值在此刻捕获（组件 init=mount；宿主先前 setCondition 的手调值即基线）
  const initialTabTraversal = commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION);
  /** 本实例是否写过槽——没写过就不在卸载时反写，避免冲掉宿主挂载后的手调。 */
  let written = false;
  onDestroy(() => {
    if (written) commands.setCondition(TAB_TRAVERSAL_CONDITION, initialTabTraversal);
  });
  return {
    bindProp(input) {
      const tabTraversal = input?.keyboard?.tabTraversal;
      if (tabTraversal === undefined) {
        // input 整体/该项未指定=不控制该槽；先前写过则恢复挂载前值（声明收场）
        if (!written) return;
        written = false;
        commands.setCondition(TAB_TRAVERSAL_CONDITION, initialTabTraversal);
        return;
      }
      written = true;
      commands.setCondition(TAB_TRAVERSAL_CONDITION, tabTraversal);
    },
  };
}
