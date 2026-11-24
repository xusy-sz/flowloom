// @vitest-environment jsdom
// CanvasView `input` 顶层 prop（票 02）：`input.keyboard.tabTraversal` 声明式写
// `tabTraversal` 条件——false 时 Tab/Shift+Tab 不 preventDefault、选区不动（浏览器
// 原生焦点可穿过画布；jsdom 无原生 tab 序，断言事件未被吞+选区不变）；true/缺省
// 逐字回到图序遍历。声明式槽语义：input 整体 undefined 不碰槽、部分对象只覆盖指定
// 项、卸载/回 undefined 恢复挂载前条件值（不硬复位）；多画布各写各的 controller。
// 宿主自绑 Tab（无 condition）不受开关影响；控件域隔离守卫不回归。真事件路（jsdom+
// 真编译组件）。夹具 InputProps.svelte.ts=$state 代理 props（FocusProps 先例）。
import { describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph, TAB_TRAVERSAL_CONDITION } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';
import type { CanvasInput } from './input-props';
import { createInputProps, type InputPropsState } from '../../fixtures/InputProps.svelte';

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
    widgets: [{ name: 'note', kind: 'text', label: '备注' }],
  },
]);

interface Mounted {
  controller: CanvasController;
  props: InputPropsState;
  target: HTMLElement;
  canvas: HTMLElement;
  teardown: () => void;
}

/** a(0,0)/b(0,100)/c(0,200)；e1=a→b（图序遍历顺序 a→b→c）。 */
function makeController(): CanvasController {
  let graph = createGraph();
  for (const [i, id] of ['a', 'b', 'c'].entries()) {
    graph = addNode(graph, { id, typeId: 'step', x: 0, y: i * 100, data: {} });
  }
  graph = addEdge(graph, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return createCanvasController({ registry, initialGraph: graph });
}

function mountView(controller: CanvasController, input?: CanvasInput): Mounted {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = createInputProps(controller, input);
  const instance = mount(CanvasView, { target, props });
  flushSync();
  let detached = false;
  return {
    controller,
    props,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    teardown: () => {
      if (detached) return;
      detached = true;
      unmount(instance);
      target.remove();
    },
  };
}

const selectedIds = (m: Mounted): string[] => [...m.controller.getSelectionState().selected];

/** 真 keydown 点火；返回浏览器默认动作是否仍未被取消（true=未吞）。 */
function fireKey(el: Element, init: KeyboardEventInit): boolean {
  return el.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
  );
}

function selectNode(m: Mounted, index: number): void {
  const at = { clientX: 80, clientY: 24 + index * 100 };
  m.canvas.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, ...at }));
  m.canvas.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, ...at }));
  flushSync();
}

describe('Tab 遍历开关（票 02——input.keyboard.tabTraversal）', () => {
  it('false：Tab/Shift+Tab 不 preventDefault、选区不动；绑定仍在表里、程序化仍可执行', () => {
    const m = mountView(makeController(), { keyboard: { tabTraversal: false } });
    try {
      expect(m.controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      m.canvas.dispatchEvent(tab);
      expect(tab.defaultPrevented).toBe(false); // 浏览器原生焦点可穿过画布
      const shiftTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      m.canvas.dispatchEvent(shiftTab);
      expect(shiftTab.defaultPrevented).toBe(false);
      expect(selectedIds(m)).toEqual([]); // 遍历命令未触发
      expect(m.canvas.hasAttribute('aria-activedescendant')).toBe(false);
      // bindings() 仍列两条 Tab 绑定及其条件（条件关≠删绑定）
      const tabBindings = m.controller.commands.bindings().filter((b) => b.combo.key === 'tab');
      expect(tabBindings).toHaveLength(2);
      expect(tabBindings.every((b) => b.condition === TAB_TRAVERSAL_CONDITION)).toBe(true);
      // executeCommand 恒可用（开关关的是绑定生效，不是命令存在）
      expect(m.controller.commands.executeCommand('fl:select-next')).toBe(true);
      expect(selectedIds(m)).toEqual(['a']);
    } finally {
      m.teardown();
    }
  });

  it('true 与缺省：Tab/Shift+Tab 命中消费（preventDefault）、遍历改选区、aria 跟随', () => {
    for (const input of [{ keyboard: { tabTraversal: true } }, undefined] as const) {
      const m = mountView(makeController(), input);
      try {
        expect(m.controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(true);
        expect(fireKey(m.canvas, { key: 'Tab' })).toBe(false); // 消费且 preventDefault
        flushSync();
        expect(selectedIds(m)).toEqual(['a']);
        expect(m.canvas.getAttribute('aria-activedescendant')!).toMatch(/-a$/);
        expect(fireKey(m.canvas, { key: 'Tab', shiftKey: true })).toBe(false);
        expect(selectedIds(m)).toEqual(['c']); // prev 从首 wrap 回图序末
        expect(m.controller.canUndo()).toBe(false); // 遍历零快照
      } finally {
        m.teardown();
      }
    }
  });

  it('控件域隔离不回归：开关关闭与开启下，widget 输入框内 Tab 均不被吞', () => {
    for (const tabTraversal of [false, true]) {
      const m = mountView(makeController(), { keyboard: { tabTraversal } });
      try {
        selectNode(m, 0);
        const input = m.target.querySelector(
          '.fl-node[data-fl-node="a"] [data-fl-widget="note"] input',
        )!;
        const before = selectedIds(m);
        expect(fireKey(input, { key: 'Tab' })).toBe(true); // 控件域守卫：不 preventDefault
        expect(selectedIds(m)).toEqual(before);
      } finally {
        m.teardown();
      }
    }
  });

  it('宿主自绑 Tab（无 condition）在开关关闭时仍执行——开关只拦默认遍历两条', () => {
    const controller = makeController();
    const run = vi.fn();
    controller.commands.register({ id: 'host:tab', label: '宿主 Tab', run });
    controller.commands.bind({ key: 'tab', ctrl: false, alt: false, shift: false }, 'host:tab');
    const m = mountView(controller, { keyboard: { tabTraversal: false } });
    try {
      expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
      expect(fireKey(m.canvas, { key: 'Tab' })).toBe(false); // 宿主绑定命中=消费
      expect(run).toHaveBeenCalledTimes(1);
      expect(selectedIds(m)).toEqual([]); // 遍历未触发
    } finally {
      m.teardown();
    }
  });
});

describe('input 声明式槽语义（票 02——不碰槽/恢复前值/多画布独立）', () => {
  it('undefined 不碰槽：宿主先设条件值原样保留，卸载也不冲掉', () => {
    const controller = makeController();
    controller.commands.setCondition(TAB_TRAVERSAL_CONDITION, false);
    const m = mountView(controller); // 不传 input
    try {
      expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
      expect(fireKey(m.canvas, { key: 'Tab' })).toBe(true); // 仍是宿主设的关闭态
    } finally {
      m.teardown();
    }
    expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
  });

  it('卸载恢复挂载前值（非硬复位）；回 undefined 亦恢复，再给值重新生效', () => {
    const controller = makeController();
    controller.commands.setCondition(TAB_TRAVERSAL_CONDITION, true); // 挂载前=开
    const m = mountView(controller, { keyboard: { tabTraversal: false } });
    expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
    m.props.input = undefined; // 回 undefined=恢复挂载前值（true），不硬复位 false
    flushSync();
    expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(true);
    m.props.input = { keyboard: { tabTraversal: false } }; // 再给值=重新写入
    flushSync();
    expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
    m.teardown();
    expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(true);
  });

  it('部分 input 对象只覆盖指定项：{} / keyboard:{} 都不碰条件槽', () => {
    const controller = makeController();
    controller.commands.setCondition(TAB_TRAVERSAL_CONDITION, false);
    const m = mountView(controller, {});
    try {
      expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
      m.props.input = { keyboard: {} };
      flushSync();
      expect(controller.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
      expect(fireKey(m.canvas, { key: 'Tab' })).toBe(true);
    } finally {
      m.teardown();
    }
  });

  it('多画布独立：A 关 B 开互不串扰；卸载 A 不影响 B', () => {
    const controllerA = makeController();
    const controllerB = makeController();
    const a = mountView(controllerA, { keyboard: { tabTraversal: false } });
    const b = mountView(controllerB, { keyboard: { tabTraversal: true } });
    try {
      expect(controllerA.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(false);
      expect(controllerB.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(true);
      expect(fireKey(a.canvas, { key: 'Tab' })).toBe(true); // A 穿过
      expect(selectedIds(a)).toEqual([]);
      expect(fireKey(b.canvas, { key: 'Tab' })).toBe(false); // B 遍历
      expect(selectedIds(b)).toEqual(['a']);
      a.teardown();
      expect(controllerB.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION)).toBe(true);
      expect(fireKey(b.canvas, { key: 'Tab' })).toBe(false);
      expect(selectedIds(b)).toEqual(['b']);
    } finally {
      a.teardown(); // 幂等
      b.teardown();
    }
  });
});
