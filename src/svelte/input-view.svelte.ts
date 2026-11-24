/** `CanvasView.input` 的声明式槽绑定（票 02，read-only-view.svelte.ts 先例）：
 * prop 语义=undefined 不表态、不碰槽；给定项写入；变更即更新；卸载或变回
 * undefined 恢复**挂载前**的值（不是硬复位——不冲掉宿主手调）。
 * 两档：`keyboard.tabTraversal` → `tabTraversal` 条件（条件关=默认 Tab/Shift+Tab
 * 两条绑定不参与 match，绑定仍在表里）；`pointer` → controller 指针配置槽（票 04，
 * 空画布左键路由与 `data-fl-empty-drag` 数据钩读面）。两档各自记「写过」标记，
 * 卸载只恢复写过的槽。pointer 另暴露 `$state` 反应式镜像供组件模板读。 */
import { onDestroy } from 'svelte';
import { TAB_TRAVERSAL_CONDITION } from '../kernel/index';
import { resolveInputPointer } from './input-props';
import type { CanvasInput, ResolvedInputPointer } from './input-props';
import type { CanvasController } from './controller';

export interface InputView {
  /** 当前生效指针配置（$state 反应式——模板读取即订阅；声明式槽写入时更新）。 */
  readonly pointer: ResolvedInputPointer;
  /** prop 声明式绑定（在 $effect 中调用：prop 变更即重跑）。 */
  bindProp(input: CanvasInput | undefined): void;
}

type KeyboardHost = Pick<CanvasController, 'commands'>;
type PointerHost = Pick<CanvasController, 'setInputPointer' | 'getInputPointer'>;

interface SlotBinding {
  bind(input: CanvasInput | undefined): void;
  restore(): void;
}

interface PointerBinding extends SlotBinding {
  readonly current: ResolvedInputPointer;
}

export function createInputView(host: KeyboardHost & PointerHost): InputView {
  const keyboard = createKeyboardBinding(host);
  const pointer = createPointerBinding(host);
  onDestroy(() => {
    keyboard.restore();
    pointer.restore();
  });
  return {
    get pointer() {
      return pointer.current;
    },
    bindProp(input) {
      keyboard.bind(input);
      pointer.bind(input);
    },
  };
}

/** 键盘档：条件值挂载前捕获+「写过」标记（没写过就不反写，避免冲掉宿主手调）。 */
function createKeyboardBinding(host: KeyboardHost): SlotBinding {
  const initial = host.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION);
  let wrote = false;
  return {
    bind(input) {
      const tabTraversal = input?.keyboard?.tabTraversal;
      if (tabTraversal === undefined) {
        if (!wrote) return;
        wrote = false;
        host.commands.setCondition(TAB_TRAVERSAL_CONDITION, initial);
        return;
      }
      wrote = true;
      host.commands.setCondition(TAB_TRAVERSAL_CONDITION, tabTraversal);
    },
    restore() {
      if (wrote) host.commands.setCondition(TAB_TRAVERSAL_CONDITION, initial);
    },
  };
}

/** 指针档同款语义；部分对象写解析值（未指定键取缺省，不沿用旧值），镜像随写更新。 */
function createPointerBinding(host: PointerHost): PointerBinding {
  const initial = host.getInputPointer();
  let wrote = false;
  let current = $state<ResolvedInputPointer>(initial);
  return {
    get current() {
      return current;
    },
    bind(input) {
      if (input?.pointer === undefined) {
        if (!wrote) return;
        wrote = false;
        host.setInputPointer(initial);
        current = host.getInputPointer();
        return;
      }
      wrote = true;
      host.setInputPointer(resolveInputPointer(input.pointer));
      current = host.getInputPointer();
    },
    restore() {
      if (wrote) host.setInputPointer(initial);
    },
  };
}
