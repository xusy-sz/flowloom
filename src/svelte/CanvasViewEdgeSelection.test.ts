// @vitest-environment jsdom
// CanvasView 边选中挂载缝（票 13）：真事件路点边选中/Ctrl 加选与节点共存/空白与
// Esc 清边/悬停 data-fl-edge-hover/Delete 节点+边一张快照 undo/只读拦 Delete 但
// 允许选中——DOM data 钩子为公共契约（库零内建颜色，宿主 CSS/token 消费）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../kernel/index';
import type { CanvasGraphState, ModifierKey } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller-types';
import CanvasView from './CanvasView.svelte';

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

function mountCanvas(readOnly = false): Mounted {
  const controller = createCanvasController({ registry, initialGraph: demoGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller, readOnly } });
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

/** jsdom 无 PointerEvent：MouseEvent 携同型字段足够（管线只读 clientX/Y/button/modifiers）。 */
function firePointer(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

const noMod: ModifierKey[] = [];
function clickAt(f: Mounted, x: number, y: number, modifiers: ModifierKey[] = noMod): void {
  firePointer(f.canvas, 'pointerdown', { button: 0, clientX: x, clientY: y, ...mods(modifiers) });
  firePointer(f.canvas, 'pointerup', { clientX: x, clientY: y, ...mods(modifiers) });
  flushSync();
}
function mods(modifiers: ModifierKey[]): Pick<MouseEventInit, 'ctrlKey' | 'shiftKey'> {
  return { ctrlKey: modifiers.includes('ctrl'), shiftKey: modifiers.includes('shift') };
}
function edgePath(f: Mounted, id: string): HTMLElement | null {
  return f.target.querySelector(`[data-fl-edge="${id}"]`);
}
function deleteKey(f: Mounted): void {
  f.canvas.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
  );
  flushSync();
}

describe('CanvasView 边选中（票 13）', () => {
  it('点边=选中并落 data-fl-edge-selected；节点清空、图零变化零快照', () => {
    const f = mountCanvas();
    try {
      const graph = f.controller.getState();
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(false);
      clickAt(f, 180, 34);
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual(['e1']);
      expect(f.controller.getSelectedNodes()).toEqual([]);
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(true);
      expect(edgePath(f, 'e2')!.hasAttribute('data-fl-edge-selected')).toBe(false);
      expect(f.controller.getState()).toBe(graph); // 点击=选中，不插中继点
      expect(f.controller.canUndo()).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('Ctrl 点边=边与节点选区共存；再 Ctrl 点减选；Esc 双清', () => {
    const f = mountCanvas();
    try {
      clickAt(f, 80, 24); // 点 a
      clickAt(f, 180, 34, ['ctrl']);
      expect(f.controller.getSelectedNodes().map((n) => n.id)).toEqual(['a']);
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual(['e1']);
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(true);
      clickAt(f, 180, 34, ['ctrl']);
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual([]);
      clickAt(f, 180, 34);
      f.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      flushSync();
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual([]);
      expect(f.controller.getSelectedNodes()).toEqual([]);
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('指针悬停边=落 data-fl-edge-hover；移到空白清除', () => {
    const f = mountCanvas();
    try {
      firePointer(f.canvas, 'pointermove', { clientX: 180, clientY: 34 });
      flushSync();
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-hover')).toBe(true);
      expect(edgePath(f, 'e2')!.hasAttribute('data-fl-edge-hover')).toBe(false);
      firePointer(f.canvas, 'pointermove', { clientX: 500, clientY: 300 });
      flushSync();
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-hover')).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('Delete 同删选中节点与边：一张快照 undo 全复原、钩子消失', () => {
    const f = mountCanvas();
    try {
      clickAt(f, 80, 24); // a
      f.controller.selectEdge('e2', { additive: true }); // e2（不连 a）——走宿主面避开点边 reroute 留点
      flushSync();
      expect(f.controller.canUndo()).toBe(false);
      deleteKey(f);
      expect(f.controller.getState().nodes.map((n) => n.id)).toEqual(['b', 'c', 'd']);
      expect(f.controller.getState().edges).toEqual([]);
      expect(edgePath(f, 'e2')).toBeNull();
      expect(f.controller.undo()).toBe(true);
      flushSync();
      expect(f.controller.getState().nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
      expect(edgePath(f, 'e2')).not.toBeNull();
      expect(edgePath(f, 'e2')!.hasAttribute('data-fl-edge-selected')).toBe(false);
      expect(f.controller.canUndo()).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('只读：点边照常选中（选=看）且不插点；Delete 被拦零快照', () => {
    const f = mountCanvas(true);
    try {
      expect(f.canvas.getAttribute('data-fl-read-only')).toBe('true');
      clickAt(f, 80, 24); // 先选节点 a（只读点选照常）
      const graph = f.controller.getState();
      clickAt(f, 180, 34); // 只读边路径按压放行选区机（票 13）：选边、不插点
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual(['e1']);
      expect(f.controller.getSelectedNodes()).toEqual([]);
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(true);
      expect(f.controller.getRerouteState().gesture.kind).toBe('idle');
      expect(f.controller.getState()).toBe(graph); // 不插中继点/不改图
      deleteKey(f);
      expect(f.controller.getState()).toBe(graph);
      expect(f.controller.canUndo()).toBe(false);
      expect(edgePath(f, 'e1')!.hasAttribute('data-fl-edge-selected')).toBe(true);
    } finally {
      f.teardown();
    }
  });
});
