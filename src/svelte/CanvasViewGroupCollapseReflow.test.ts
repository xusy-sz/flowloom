// @vitest-environment jsdom
// CanvasView 分组折叠让位读数（票 11）：折叠钮路径折叠后组外同排右侧/同列下方节点
// 的 DOM 坐标随内核让位（c 600→420、d 200→176），压缩盒几何不变；展开还原；undo/redo
// 读数逐相精确。渲染层不另算几何——位置全部来自内核图状态。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { GROUP_COLLAPSED_HEIGHT, GROUP_COLLAPSED_WIDTH, groupNodes } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasGraphState } from '../kernel/types';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  groupBox: () => HTMLElement | null;
  nodeBox: (id: string) => HTMLElement | null;
  teardown: () => void;
}

/** a(0,0)/b(200,0) 成组 g1（框 -20,-20,400×88）；c(600,0) 同排右侧、d(0,200) 同列下方。 */
function baseGraph(): CanvasGraphState {
  const base: CanvasGraphState = {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      { id: 'c', typeId: 'step', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 'step', x: 0, y: 200, data: {} },
    ],
    edges: [],
    groups: [],
    subgraphs: [],
  };
  return groupNodes({ registry: createNodeRegistry() }, base, 'g1', ['a', 'b']);
}

function mountView(): Mounted {
  const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
  const controller = createCanvasController({ registry, initialGraph: baseGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller } });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    groupBox: () => target.querySelector('[data-fl-group="g1"]'),
    nodeBox: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

function fire(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

/** 折叠钮真实点击链（pointerdown→pointerup→click；按钮自吞画布手势）。 */
function clickToggle(f: Mounted): HTMLButtonElement {
  fire(f.canvas, 'pointermove', { clientX: 180, clientY: 10 });
  flushSync();
  const button = f.groupBox()!.querySelector('[data-fl-group-toggle]') as HTMLButtonElement;
  fire(button, 'pointerdown', { button: 0 });
  fire(button, 'pointerup', {});
  button.click();
  flushSync();
  return button;
}

describe('CanvasView 分组折叠让位读数（票 11）', () => {
  it('折叠钮路径：同排右侧/同列下方节点 DOM 坐标随让位；展开还原', () => {
    const f = mountView();
    try {
      expect(f.nodeBox('c')!.style.left).toBe('600px');
      expect(f.nodeBox('d')!.style.top).toBe('200px');
      const button = clickToggle(f);
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(f.groupBox()!.style.width).toBe(`${GROUP_COLLAPSED_WIDTH}px`);
      expect(f.groupBox()!.style.height).toBe(`${GROUP_COLLAPSED_HEIGHT}px`);
      expect(f.nodeBox('c')!.style.left).toBe('420px');
      expect(f.nodeBox('d')!.style.top).toBe('176px');
      f.controller.toggleGroupCollapsed('g1');
      flushSync();
      expect(f.nodeBox('c')!.style.left).toBe('600px');
      expect(f.nodeBox('d')!.style.top).toBe('200px');
      expect(f.groupBox()!.style.width).toBe('400px');
    } finally {
      f.teardown();
    }
  });

  it('undo/redo 读数逐相精确：undo 回展开原位、redo 回折叠让位位', () => {
    const f = mountView();
    try {
      f.controller.toggleGroupCollapsed('g1');
      flushSync();
      expect(f.nodeBox('c')!.style.left).toBe('420px');
      f.controller.undo();
      flushSync();
      expect(f.nodeBox('c')!.style.left).toBe('600px');
      expect(f.nodeBox('d')!.style.top).toBe('200px');
      expect(f.groupBox()!.style.width).toBe('400px');
      f.controller.redo();
      flushSync();
      expect(f.nodeBox('c')!.style.left).toBe('420px');
      expect(f.nodeBox('d')!.style.top).toBe('176px');
      expect(f.groupBox()!.style.width).toBe(`${GROUP_COLLAPSED_WIDTH}px`);
    } finally {
      f.teardown();
    }
  });
});
