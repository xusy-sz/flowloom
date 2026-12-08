// @vitest-environment jsdom
// CanvasView 边悬停剪断与隐藏连线挂载缝（票 14，spec §4.5）：edgeTools 缺省关零
// 剪断钮；悬停约 400ms 在边中点落 data-fl-edge-cut、点击删边恰一张快照可 undo、
// 指针离开/Esc 收起；触屏与只读姿态不显示；edgeHidden 卸载连线视觉层并清边选中，
// 图/连接关系/导出原样（data-fl-edge-hidden 钩子 + data-fl-edge-count 不动）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../kernel/index';
import type { CanvasGraphState } from '../kernel/index';
import * as kernelModule from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller-types';
import CanvasView from './CanvasView.svelte';
import {
  createEdgeToolsProps,
  type EdgeToolsPropsState,
} from '../../fixtures/EdgeToolsProps.svelte';

const registry = createNodeRegistry([
  {
    typeId: 't',
    label: 'T',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** a(0,0)/b(200,0)/c(400,0)/d(0,200)：e1=a→b 中点(180,34)、e2=b→c 中点(380,34)。 */
function demoGraph(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  g = addNode(g, { id: 'c', typeId: 't', x: 400, y: 0, data: {} });
  g = addNode(g, { id: 'd', typeId: 't', x: 0, y: 200, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return addEdge(g, {
    id: 'e2',
    from: { nodeId: 'b', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
  });
}

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  teardown: () => void;
}

function mountCanvas(
  props: { edgeTools?: boolean; edgeHidden?: boolean; readOnly?: boolean } = {},
): Mounted {
  const controller = createCanvasController({ registry, initialGraph: demoGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller, ...props } });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 反应式 props（edgeHidden 翻转用）：$state 代理直喂 mount，赋值即重渲。 */
function mountReactive(): Mounted & { props: EdgeToolsPropsState } {
  const controller = createCanvasController({ registry, initialGraph: demoGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = createEdgeToolsProps(controller);
  const instance = mount(CanvasView, { target, props });
  flushSync();
  return {
    controller,
    target,
    props,
    canvas: target.querySelector('.fl-canvas')!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** jsdom 无 PointerEvent：MouseEvent 携同型字段 + pointerType 自定义属性。 */
function firePointer(
  el: HTMLElement,
  type: string,
  init: MouseEventInit = {},
  pointerType = 'mouse',
): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  el.dispatchEvent(event);
}

function hoverEdge(f: Mounted, x = 180, y = 34, pointerType = 'mouse'): void {
  firePointer(f.canvas, 'pointermove', { clientX: x, clientY: y }, pointerType);
  flushSync();
}

function cutButton(f: Mounted): HTMLElement | null {
  return f.target.querySelector('[data-fl-edge-cut]');
}

function edgePath(f: Mounted, id: string): HTMLElement | null {
  return f.target.querySelector(`[data-fl-edge="${id}"]`);
}

function pressEscape(f: Mounted): void {
  f.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  flushSync();
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CanvasView 边悬停剪断（票 14）', () => {
  it('缺省关：悬停超时不显示剪断钮、无隐藏钩子（零 DOM 变化）', () => {
    const f = mountCanvas();
    try {
      hoverEdge(f);
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(f)).toBeNull();
      expect(f.target.querySelector('[data-fl-edge-cut]')).toBeNull();
      expect(f.canvas.hasAttribute('data-fl-edge-hidden')).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('悬停 400ms 在边中点显示；点击删一条边、恰一张快照、undo 复原', () => {
    const f = mountCanvas({ edgeTools: true });
    try {
      hoverEdge(f);
      vi.advanceTimersByTime(399);
      flushSync();
      expect(cutButton(f)).toBeNull(); // 未满 400ms 不出现
      vi.advanceTimersByTime(1);
      flushSync();
      const button = cutButton(f)!;
      expect(button).not.toBeNull();
      expect(button.getAttribute('data-fl-edge-cut')).toBe('e1');
      expect(button.style.left).toBe('180px');
      expect(button.style.top).toBe('34px');
      expect(f.controller.canUndo()).toBe(false);
      button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      flushSync();
      expect(f.controller.getState().edges.map((e) => e.id)).toEqual(['e2']);
      expect(cutButton(f)).toBeNull();
      expect(f.controller.getSelectionState().selected.size).toBe(0); // 不抢画布手势
      expect(f.controller.canUndo()).toBe(true); // 恰一张快照
      expect(f.controller.undo()).toBe(true);
      flushSync();
      expect(f.controller.getState().edges.map((e) => e.id)).toEqual(['e1', 'e2']);
      expect(edgePath(f, 'e1')).not.toBeNull();
      expect(f.controller.canUndo()).toBe(false); // 只此一张
    } finally {
      f.teardown();
    }
  });

  it('指针离开画布收起；Esc 收起，且悬停不下时不再自动复现', () => {
    const f = mountCanvas({ edgeTools: true });
    try {
      hoverEdge(f);
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(f)).not.toBeNull();
      firePointer(f.canvas, 'pointerleave');
      flushSync();
      expect(cutButton(f)).toBeNull();

      hoverEdge(f);
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(f)).not.toBeNull();
      pressEscape(f);
      expect(cutButton(f)).toBeNull();
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(f)).toBeNull(); // Esc 后同一悬停不再复现
    } finally {
      f.teardown();
    }
  });

  it('触屏指针不启用；只读姿态隐藏剪断钮', () => {
    const touch = mountCanvas({ edgeTools: true });
    try {
      hoverEdge(touch, 180, 34, 'touch');
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(touch)).toBeNull();
    } finally {
      touch.teardown();
    }
    const readOnly = mountCanvas({ edgeTools: true, readOnly: true });
    try {
      expect(readOnly.canvas.getAttribute('data-fl-read-only')).toBe('true');
      hoverEdge(readOnly);
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(readOnly)).toBeNull();
    } finally {
      readOnly.teardown();
    }
  });

  it('锁定端点（Delete 同判据）：不显钮、点击拒绝零快照；解锁后可剪', () => {
    const f = mountCanvas({ edgeTools: true });
    try {
      f.controller.setNodeLocks({ ids: ['a'] }); // e1=a→b 冻结
      hoverEdge(f);
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(f)).toBeNull(); // 冻结边不揭示
      expect(f.controller.canUndo()).toBe(false);

      // 先揭示再上锁（锁单零通知、target 未重算）：点击必须二次拒绝
      f.controller.setNodeLocks(undefined);
      firePointer(f.canvas, 'pointermove', { clientX: 500, clientY: 300 });
      flushSync();
      hoverEdge(f);
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(f)).not.toBeNull();
      f.controller.setNodeLocks({ ids: ['a'] });
      cutButton(f)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      flushSync();
      expect(f.controller.getState().edges.map((e) => e.id)).toEqual(['e1', 'e2']);
      expect(f.controller.canUndo()).toBe(false); // 零快照
      expect(cutButton(f)).toBeNull();

      // 解锁后移开再回：重新揭示并可剪（一张快照）
      f.controller.setNodeLocks(undefined);
      firePointer(f.canvas, 'pointermove', { clientX: 500, clientY: 300 });
      flushSync();
      hoverEdge(f);
      vi.advanceTimersByTime(400);
      flushSync();
      cutButton(f)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      flushSync();
      expect(f.controller.getState().edges.map((e) => e.id)).toEqual(['e2']);
      expect(f.controller.canUndo()).toBe(true);
    } finally {
      f.teardown();
    }
  });
});

describe('CanvasView 隐藏连线（票 14）', () => {
  it('edgeHidden 卸载连线层与 data-fl-edge 钩子：图/边计数/导出原样、零快照', () => {
    const f = mountCanvas({ edgeHidden: true });
    try {
      expect(f.canvas.getAttribute('data-fl-edge-hidden')).toBe('true');
      expect(f.target.querySelector('.fl-edges')).toBeNull();
      expect(f.target.querySelector('[data-fl-edge]')).toBeNull();
      expect(f.canvas.getAttribute('data-fl-edge-count')).toBe('2');
      expect(f.controller.getState().edges.map((e) => e.id)).toEqual(['e1', 'e2']);
      expect(f.controller.canUndo()).toBe(false);
      const svg = f.controller.exportSVG();
      expect((svg.match(/stroke-width="3"/g) ?? []).length).toBe(2); // 导出仍吃图数据
    } finally {
      f.teardown();
    }
    const off = mountCanvas();
    try {
      expect(off.canvas.hasAttribute('data-fl-edge-hidden')).toBe(false);
      expect(off.target.querySelector('.fl-edges')).not.toBeNull();
    } finally {
      off.teardown();
    }
  });

  it('进入隐藏清空边选中；恢复后连线层重挂且不恢复选中（零图变零快照）', () => {
    const f = mountReactive();
    try {
      const graph = f.controller.getState();
      expect(f.controller.selectEdge('e1')).toBe(true);
      flushSync();
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual(['e1']);
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(true);

      f.props.edgeHidden = true;
      flushSync();
      expect(f.canvas.getAttribute('data-fl-edge-hidden')).toBe('true');
      expect(f.target.querySelector('.fl-edges')).toBeNull();
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual([]);
      expect(f.controller.getState()).toBe(graph); // 零图变
      expect(f.controller.canUndo()).toBe(false); // 零快照

      hoverEdge(f); // 隐藏态悬停不产剪断钮（即使 edgeTools 关）
      vi.advanceTimersByTime(400);
      flushSync();
      expect(cutButton(f)).toBeNull();

      f.props.edgeHidden = false;
      flushSync();
      expect(f.canvas.hasAttribute('data-fl-edge-hidden')).toBe(false);
      expect(edgePath(f, 'e1')).not.toBeNull();
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('edgeHidden 跳过边命中（不调 hitTestSelectableEdge）并清悬停态', () => {
    const spy = vi.spyOn(kernelModule, 'hitTestSelectableEdge');
    const f = mountReactive();
    try {
      hoverEdge(f);
      expect(spy).toHaveBeenCalledTimes(1); // 正常态照常命中（ticket 13 钩子）
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-hover')).toBe(true);

      f.props.edgeHidden = true;
      flushSync();
      spy.mockClear();
      hoverEdge(f); // 隐藏态 pointermove：不跑边命中
      expect(spy).not.toHaveBeenCalled();

      f.props.edgeHidden = false;
      flushSync();
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-hover')).toBe(false);
    } finally {
      spy.mockRestore();
      f.teardown();
    }
  });
});
