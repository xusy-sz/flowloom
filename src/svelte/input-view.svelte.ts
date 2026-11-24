/** `CanvasView.input` 的声明式槽绑定（票 02，read-only-view.svelte.ts 先例）：
 * prop 语义=undefined 不表态、不碰槽；给定项写入；变更即更新；卸载或变回
 * undefined 恢复**挂载前**的值（不是硬复位——不冲掉宿主手调）。
 * 两档：`keyboard.tabTraversal` → `tabTraversal` 条件（条件关=默认 Tab/Shift+Tab
 * 两条绑定不参与 match，绑定仍在表里）；`pointer` → controller 指针配置槽（票 04，
 * `data-fl-empty-drag` 数据钩与空画布左键路由同读的配置面）。两档共用声明式槽
 * 骨架（复核 K：挂载前值捕获+「写过」标记），卸载只恢复写过的槽。pointer 另暴露
 * `$state` 反应式镜像供组件模板与路由 getter 读（镜像更新点在写回调内，不藏进
 * 骨架）。 */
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

/** 声明式槽骨架：undefined=不表态（没写过就不反写，避免冲掉宿主手调）；写过则
 * 写回挂载前值。值→写的映射归各档（条件/指针槽）。 */
interface DeclarativeSlot<T> {
  bind(value: T | undefined): void;
  restore(): void;
}

function createDeclarativeSlot<T>(initial: T, write: (value: T) => void): DeclarativeSlot<T> {
  let wrote = false;
  return {
    bind(value) {
      if (value === undefined) {
        if (!wrote) return;
        wrote = false;
        write(initial);
        return;
      }
      wrote = true;
      write(value);
    },
    restore() {
      if (wrote) write(initial);
    },
  };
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

/** 键盘档：条件值经骨架声明式绑定（未给 tabTraversal=不碰条件槽）。 */
function createKeyboardBinding(host: KeyboardHost): SlotBinding {
  const slot = createDeclarativeSlot(
    host.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION),
    (enabled) => host.commands.setCondition(TAB_TRAVERSAL_CONDITION, enabled),
  );
  return {
    bind: (input) => slot.bind(input?.keyboard?.tabTraversal),
    restore: slot.restore,
  };
}

/** 指针档同款骨架；部分对象写解析值（未指定键取缺省，不沿用旧值）。写回调同步
 * 更新 `$state` 镜像——模板与路由 getter 读同一份反应式值。 */
function createPointerBinding(host: PointerHost): PointerBinding {
  const initial = host.getInputPointer();
  let current = $state<ResolvedInputPointer>(initial);
  const slot = createDeclarativeSlot(initial, (value: ResolvedInputPointer) => {
    host.setInputPointer(value);
    current = host.getInputPointer();
  });
  return {
    get current() {
      return current;
    },
    bind(input) {
      const pointer = input?.pointer;
      slot.bind(pointer === undefined ? undefined : resolveInputPointer(pointer));
    },
    restore: slot.restore,
  };
}
