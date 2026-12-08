// @vitest-environment jsdom
// GapHandles 间距手柄卫星挂载缝（票 07）：选中 ≥2 普通节点时在轴序相邻间隙出
// 手柄（同排/同列=交叉轴投影交叠够）；单节点/组内成员/保留型不显示；拖动一段
// 间隙=后续节点顺序推移、预览帧不落快照、松手恰一张（undo 全回）；双击均分该轴
// （与 distributeSelection 同源）；全程不改选区。事件走真实 DOM 指针路（jsdom 无
// PointerEvent 构造器——MouseEvent 携同型字段，Minimap/CanvasView 测试先例）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SUBGRAPH_TYPE_ID } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import GapHandles from './GapHandles.svelte';
import type { CanvasGraphState, CanvasNode, ModifierKey } from '../kernel/types';

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  root: () => HTMLElement | null;
  handle: (axis: 'horizontal' | 'vertical', segment: number) => HTMLElement | null;
  teardown: () => void;
}

function step(id: string, x: number, y: number): CanvasNode {
  return { id, typeId: 'step', x, y, data: {} };
}

function graphOf(nodes: CanvasNode[], groups: CanvasGraphState['groups'] = []): CanvasGraphState {
  return { nodes, edges: [], groups, subgraphs: [] };
}

function mountHandles(graph: CanvasGraphState): Mounted {
  const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
  const controller = createCanvasController({ registry, initialGraph: graph });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(GapHandles, { target, props: { controller } });
  flushSync();
  return {
    controller,
    target,
    root: () => target.querySelector('[data-fl-gap-handles]'),
    handle: (axis, segment) =>
      target.querySelector<HTMLElement>(
        `[data-fl-gap-handle][data-fl-gap-axis="${axis}"][data-fl-gap-segment="${segment}"]`,
      ),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 真事件路点选（画布本地屏幕坐标=图坐标——scale 1 偏移 0）；ctrl=增选。 */
function pick(f: Mounted, id: string, ctrl = false): void {
  const node = f.controller.getState().nodes.find((n) => n.id === id)!;
  const modifiers: ModifierKey[] = ctrl ? ['ctrl'] : [];
  f.controller.dispatchInput({
    type: 'pointer-down',
    x: node.x + 80,
    y: node.y + 24,
    button: 0,
    modifiers,
  });
  f.controller.dispatchInput({ type: 'pointer-up', x: node.x + 80, y: node.y + 24, modifiers });
  flushSync();
}

function pickAll(f: Mounted, ids: string[]): void {
  ids.forEach((id, index) => pick(f, id, index > 0));
}

function firePointer(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  flushSync();
}

function pos(controller: CanvasController, id: string): { x: number; y: number } {
  const node = controller.getState().nodes.find((n) => n.id === id);
  expect(node).toBeDefined();
  return { x: node!.x, y: node!.y };
}

function at(f: Mounted, id: string): { x: number; y: number } {
  return pos(f.controller, id);
}

describe('GapHandles 显隐（票 07）', () => {
  it('行选 3 节点：每段间隙一个水平手柄（垂直无重叠列不显示）；单节点/空选隐', () => {
    const f = mountHandles(graphOf([step('a', 0, 0), step('b', 200, 0), step('c', 400, 0)]));
    try {
      expect(f.root()).toBeNull(); // 空选
      pick(f, 'a');
      expect(f.root()).toBeNull(); // 单节点
      pick(f, 'b', true);
      expect(f.root()).not.toBeNull();
      expect(f.handle('horizontal', 0)).not.toBeNull(); // a→b 段
      expect(f.handle('horizontal', 1)).toBeNull(); // 两节点只有一段
      pick(f, 'c', true);
      expect(f.handle('horizontal', 0)).not.toBeNull();
      expect(f.handle('horizontal', 1)).not.toBeNull(); // b→c 段
      expect(f.handle('vertical', 0)).toBeNull(); // x 投影不重叠，无列
    } finally {
      f.teardown();
    }
  });

  it('组内成员不显示（v1 不处理组框几何）；保留型占位不显示', () => {
    const grouped = mountHandles(
      graphOf(
        [step('a', 0, 0), step('b', 200, 0)],
        [{ id: 'g1', memberIds: ['a', 'b'], x: -20, y: -20, width: 400, height: 88 }],
      ),
    );
    try {
      pickAll(grouped, ['a', 'b']);
      expect(grouped.root()).toBeNull();
    } finally {
      grouped.teardown();
    }
    const reserved = mountHandles(
      graphOf([step('a', 0, 0), { id: 'fls-1', typeId: SUBGRAPH_TYPE_ID, x: 200, y: 0, data: {} }]),
    );
    try {
      pickAll(reserved, ['a', 'fls-1']);
      expect(reserved.root()).toBeNull(); // 普通节点不足两枚
    } finally {
      reserved.teardown();
    }
  });

  it('交叉轴重叠不足不成行/列：斜放两节点无手柄', () => {
    const f = mountHandles(graphOf([step('a', 0, 0), step('b', 200, 100)]));
    try {
      pickAll(f, ['a', 'b']);
      expect(f.root()).toBeNull();
    } finally {
      f.teardown();
    }
  });
});

describe('GapHandles 拖动（票 07 手势路）', () => {
  it('拖 a→b 段 +40：b/c 顺序推移、预览不落快照、松手恰一张、undo 全回、选区不变', () => {
    const f = mountHandles(graphOf([step('a', 0, 0), step('b', 200, 0), step('c', 400, 0)]));
    try {
      pickAll(f, ['a', 'b', 'c']);
      const selected = f.controller.getSelectionState().selected;
      const handle = f.handle('horizontal', 0)!;
      firePointer(handle, 'pointerdown', { button: 0, clientX: 180, clientY: 24 });
      firePointer(handle, 'pointermove', { clientX: 220, clientY: 24 });
      // 预览帧：b/c 后缀 +40（a 不动、后续 gap 保持），仍未落快照
      expect(at(f, 'a')).toEqual({ x: 0, y: 0 });
      expect(at(f, 'b')).toEqual({ x: 240, y: 0 });
      expect(at(f, 'c')).toEqual({ x: 440, y: 0 });
      expect(f.controller.canUndo()).toBe(false);
      firePointer(handle, 'pointerup', { clientX: 220, clientY: 24 });
      expect(f.controller.canUndo()).toBe(true); // 松手恰一张
      expect(f.controller.getSelectionState().selected).toEqual(selected); // 不改选区
      expect(f.controller.undo()).toBe(true);
      expect(at(f, 'b')).toEqual({ x: 200, y: 0 });
      expect(at(f, 'c')).toEqual({ x: 400, y: 0 });
      expect(f.controller.undo()).toBe(false); // 无逐节点快照
    } finally {
      f.teardown();
    }
  });

  it('垂直列拖动：y 后缀推移、x 不动', () => {
    const f = mountHandles(graphOf([step('a', 0, 0), step('b', 0, 200), step('c', 0, 400)]));
    try {
      pickAll(f, ['a', 'b', 'c']);
      const handle = f.handle('vertical', 0)!;
      firePointer(handle, 'pointerdown', { button: 0, clientX: 80, clientY: 124 });
      firePointer(handle, 'pointermove', { clientX: 80, clientY: 172 });
      firePointer(handle, 'pointerup', { clientX: 80, clientY: 172 });
      expect(at(f, 'a')).toEqual({ x: 0, y: 0 });
      expect(at(f, 'b')).toEqual({ x: 0, y: 248 }); // gap 152+48
      expect(at(f, 'c')).toEqual({ x: 0, y: 448 }); // 后续 gap 仍 152
      expect(f.controller.undo()).toBe(true);
      expect(at(f, 'b')).toEqual({ x: 0, y: 200 });
    } finally {
      f.teardown();
    }
  });
});

describe('GapHandles 双击均分（票 07——与 distributeSelection 同源）', () => {
  it('双击手柄把该轴间距均分：落位=直接 distributeSelection、恰一张快照、选区不变', () => {
    const nodes = [step('a', 0, 0), step('b', 200, 0), step('c', 600, 0)];
    const f = mountHandles(graphOf(nodes));
    // 对照 controller：同图直接执行分布命令（数学同源读数）
    const registry = createNodeRegistry([
      { typeId: 'step', label: '步骤', inputs: [], outputs: [] },
    ]);
    const control = createCanvasController({
      registry,
      initialGraph: graphOf([step('a', 0, 0), step('b', 200, 0), step('c', 600, 0)]),
    });
    try {
      pickAll(f, ['a', 'b', 'c']);
      const selected = f.controller.getSelectionState().selected;
      f.handle('horizontal', 0)!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      flushSync();
      // 手算：span 600、内部宽和 320 → 等间隙 140 → b=300、c=600（首末不动）
      expect(at(f, 'b')).toEqual({ x: 300, y: 0 });
      expect(at(f, 'c')).toEqual({ x: 600, y: 0 });
      expect(f.controller.getSelectionState().selected).toEqual(selected);
      // 同源对账：直接命令的结果逐点相同
      control.dispatchInput({ type: 'pointer-down', x: 80, y: 24, button: 0, modifiers: [] });
      control.dispatchInput({ type: 'pointer-up', x: 80, y: 24, modifiers: [] });
      control.dispatchInput({
        type: 'pointer-down',
        x: 280,
        y: 24,
        button: 0,
        modifiers: ['ctrl'],
      });
      control.dispatchInput({ type: 'pointer-up', x: 280, y: 24, modifiers: ['ctrl'] });
      control.dispatchInput({
        type: 'pointer-down',
        x: 680,
        y: 24,
        button: 0,
        modifiers: ['ctrl'],
      });
      control.dispatchInput({ type: 'pointer-up', x: 680, y: 24, modifiers: ['ctrl'] });
      expect(control.distributeSelection('horizontal')).toBe(true);
      for (const id of ['a', 'b', 'c'] as const) {
        expect(pos(f.controller, id)).toEqual(pos(control, id)); // 同源数学逐点对账
      }
      expect(f.controller.undo()).toBe(true); // 双击恰一张
      expect(at(f, 'b')).toEqual({ x: 200, y: 0 });
      expect(f.controller.undo()).toBe(false);
    } finally {
      f.teardown();
    }
  });
});
