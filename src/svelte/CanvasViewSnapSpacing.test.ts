// @vitest-environment jsdom
// CanvasView 等间距参考标注（票 09）：同行/同列居中吸附后渲染距离标签与分段括号、
// 世界坐标/pointer-events:none/零 DOM；equalSpacing:false 回到 08 行为（对齐照旧）；
// 整组拖动按组框吸附（候选场组框表端到端）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addNode, createGraph, groupNodes } from '../kernel/index';
import type { CanvasGraphState, SnapOptions } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  teardown: () => void;
}

interface MountOptions {
  snap?: boolean | SnapOptions;
}

/** 建图（节点 160×48）+ 挂载 CanvasView。 */
function mountGraph(graph: CanvasGraphState, options: MountOptions = {}): Mounted {
  const controller = createCanvasController({ registry, initialGraph: graph });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = { controller, ...(options.snap === undefined ? {} : { snap: options.snap }) };
  const instance = mount(CanvasView, { target, props });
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

function fire(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

/** 屏幕点（拖起止——元组会在参数计数里多算逗号，用对象档守 4 参数红线）。 */
interface ScreenPoint {
  x: number;
  y: number;
}

/** 一次按下→移动（两个事件都 flush；测试随后读拖动帧参考线）。 */
function drag(m: Mounted, from: ScreenPoint, to: ScreenPoint): void {
  fire(m.canvas, 'pointerdown', { button: 0, clientX: from.x, clientY: from.y });
  flushSync();
  fire(m.canvas, 'pointermove', { clientX: to.x, clientY: to.y });
  flushSync();
}

const nodeOf = (m: Mounted, id: string) =>
  m.controller.getState().nodes.find((node) => node.id === id);

const spacingGuide = (m: Mounted, axis: 'horizontal' | 'vertical'): HTMLElement | null =>
  m.target.querySelector<HTMLElement>(`[data-fl-snap-spacing-guide="${axis}"]`);

const labelTexts = (m: Mounted): string[] =>
  [...m.target.querySelectorAll('[data-fl-snap-spacing-label]')].map(
    (label) => label.textContent?.trim() ?? '',
  );

/** 同行两候选 a(0,0)/b(400,0)，移动块 m(0,200)——中缝 40，居中目标 x=200。 */
function rowGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 400, y: 0, data: {} });
  graph = addNode(graph, { id: 'm', typeId: 'step', x: 0, y: 200, data: {} });
  return graph;
}

/** 同列两候选 a(0,0)/b(0,400)，移动块 m(0,200)——中缝 152，居中目标 y=200。 */
function columnGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 0, y: 400, data: {} });
  graph = addNode(graph, { id: 'm', typeId: 'step', x: 0, y: 200, data: {} });
  return graph;
}

/** a(0,0)/b(200,0) 成组 g1（组框 -20..380），c(392,100) 当候选。 */
function groupedGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 200, y: 0, data: {} });
  graph = addNode(graph, { id: 'c', typeId: 'step', x: 392, y: 100, data: {} });
  return groupNodes({ registry }, graph, 'g1', ['a', 'b']);
}

describe('CanvasView 等间距参考标注（票 09）', () => {
  it('同行居中：吸附到 200，渲染两段括号+两个距离标签（世界坐标，不拦指针）', () => {
    const m = mountGraph(rowGraph(), { snap: true });
    try {
      drag(m, { x: 10, y: 210 }, { x: 208, y: 10 }); // raw dx=198：居中目标 200，修正 +2
      expect(nodeOf(m, 'm')).toMatchObject({ x: 200, y: 0 });
      const guide = spacingGuide(m, 'horizontal');
      expect(guide).not.toBeNull();
      expect(
        m.target.querySelector<HTMLElement>('[data-fl-snap-guides]')?.style.pointerEvents,
      ).toBe('none');
      const segments = [
        ...m.target.querySelectorAll<HTMLElement>('[data-fl-snap-spacing-segment]'),
      ];
      expect(segments).toHaveLength(2);
      expect(segments[0]!.style.left).toBe('160px');
      expect(segments[0]!.style.top).toBe('24px');
      expect(segments[0]!.style.width).toBe('40px');
      expect(segments[1]!.style.left).toBe('360px');
      expect(labelTexts(m)).toEqual(['40', '40']);
      fire(m.canvas, 'pointerup', { clientX: 208, clientY: 10 });
      flushSync();
      expect(m.target.querySelector<HTMLElement>('[data-fl-snap-guides]')).toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('同列居中：竖直间距标签同式（distance=152，列心 x=80）', () => {
    const m = mountGraph(columnGraph(), { snap: true });
    try {
      drag(m, { x: 10, y: 208 }, { x: 10, y: 200 }); // raw dy=-8：居中目标 200，修正 +8
      expect(nodeOf(m, 'm')).toMatchObject({ x: 0, y: 200 });
      expect(spacingGuide(m, 'vertical')).not.toBeNull();
      expect(labelTexts(m)).toEqual(['152', '152']);
      const segments = [
        ...m.target.querySelectorAll<HTMLElement>('[data-fl-snap-spacing-segment]'),
      ];
      expect(segments[0]!.style.top).toBe('48px');
      expect(segments[0]!.style.height).toBe('152px');
      expect(segments[0]!.style.left).toBe('80px');
    } finally {
      m.teardown();
    }
  });

  it('equalSpacing:false 回到 08：不吸附居中、无间距标注，对齐参考线照旧', () => {
    const m = mountGraph(rowGraph(), { snap: { equalSpacing: false } });
    try {
      drag(m, { x: 10, y: 210 }, { x: 208, y: 10 }); // raw dx=198 精确跟手；y 对齐到 0
      expect(nodeOf(m, 'm')).toMatchObject({ x: 198, y: 0 });
      expect(m.target.querySelector('[data-fl-snap-spacing-guide]')).toBeNull();
      expect(m.target.querySelector('[data-fl-snap-spacing-label]')).toBeNull();
      expect(m.target.querySelector('[data-fl-snap-guide="horizontal"]')).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('无吸附候选时仍零参考线 DOM（snap 开）', () => {
    let graph = createGraph();
    graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
    graph = addNode(graph, { id: 'b', typeId: 'step', x: 900, y: 900, data: {} });
    const m = mountGraph(graph, { snap: true });
    try {
      drag(m, { x: 10, y: 10 }, { x: 110, y: 10 });
      expect(nodeOf(m, 'a')?.x).toBe(100);
      expect(m.target.querySelector<HTMLElement>('[data-fl-snap-guides]')).toBeNull();
    } finally {
      m.teardown();
    }
  });
});

describe('整组拖动按组框吸附（票 09）', () => {
  it('组框右缘贴 c 左缘：成员与组框刚性平移 +12（内容并集差 22 在阈值外）', () => {
    const m = mountGraph(groupedGraph(), { snap: true });
    try {
      drag(m, { x: 180, y: 10 }, { x: 190, y: 10 }); // 组框右缘 raw 390 → 392，修正 +2
      expect(nodeOf(m, 'a')).toMatchObject({ x: 12 });
      expect(nodeOf(m, 'b')).toMatchObject({ x: 212 });
      const box = m.target.querySelector('[data-fl-group="g1"]') as HTMLElement | null;
      expect(box?.style.left).toBe('-8px');
      expect(
        m.target.querySelector<HTMLElement>('[data-fl-snap-guide="vertical"]')?.style.left,
      ).toBe('392px');
      fire(m.canvas, 'pointerup', { clientX: 190, clientY: 10 });
      flushSync();
      expect(m.target.querySelector<HTMLElement>('[data-fl-snap-guides]')).toBeNull();
    } finally {
      m.teardown();
    }
  });
});
