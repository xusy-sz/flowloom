// @vitest-environment jsdom
// Minimap Canvas 模式挂载缝（票 06）：默认 canvas 位图——无逐节点 DOM、视口变化只
// 动 overlay（底图 clear 次数不增）、图变化重画；点击定心保持倍率；悬浮类型统计。
// 2D context 用假实现（规约 §5 Canvas 不可用时 fake context 先例）。
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import { minimapModel, miniToGraph } from './minimap-model';
import type { Minimap2DContext } from './minimap-canvas';
import type { CanvasGraphState, Size } from '../kernel/index';
import Minimap from './Minimap.svelte';

const CANVAS: Size = { width: 800, height: 600 };
const BOX = { width: 200, height: 140 };

interface FakeContext extends Minimap2DContext {
  calls: string[];
}

function fakeContext(): FakeContext {
  const calls: string[] = [];
  const push = (name: string, args: number[] = []) => calls.push(`${name}(${args.join(',')})`);
  return {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    setTransform: (...a: number[]) => push('setTransform', a),
    clearRect: (...a: number[]) => push('clearRect', a),
    scale: (...a: number[]) => push('scale', a),
    beginPath: () => push('beginPath'),
    rect: (...a: number[]) => push('rect', a),
    moveTo: (...a: number[]) => push('moveTo', a),
    lineTo: (...a: number[]) => push('lineTo', a),
    fill: () => push('fill'),
    stroke: () => push('stroke'),
  };
}

function demoRegistry() {
  return createNodeRegistry([
    { typeId: 'step', label: '步骤', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
    { typeId: 'review', label: '审查', inputs: [], outputs: [{ portId: 'out', label: '出' }] },
  ]);
}

function demoGraph(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 'review', x: 400, y: 200, data: {} });
  g = addNode(g, { id: 'c', typeId: 'step', x: 800, y: 400, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return {
    ...g,
    groups: [{ id: 'g1', memberIds: ['a', 'c'], x: -20, y: -20, width: 900, height: 500 }],
  };
}

interface Fixture {
  controller: ReturnType<typeof createCanvasController>;
  target: HTMLElement;
  root: HTMLElement;
  context: FakeContext;
  teardown: () => void;
}

let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
  originalGetContext = HTMLCanvasElement.prototype.getContext;
  const context = fakeContext();
  HTMLCanvasElement.prototype.getContext = ((type: string) =>
    type === '2d' ? context : null) as typeof HTMLCanvasElement.prototype.getContext;
  // canRenderCanvas 先看接口构造器（jsdom 无）——补一个假构造器让 canvas 档成立。
  (globalThis as Record<string, unknown>).CanvasRenderingContext2D = function FakeContext() {};
  (globalThis as { __fakeMinimapContext?: FakeContext }).__fakeMinimapContext = context;
});

afterEach(() => {
  HTMLCanvasElement.prototype.getContext = originalGetContext;
  delete (globalThis as Record<string, unknown>).CanvasRenderingContext2D;
});

function mountMinimap(
  props: { stats?: boolean; renderMode?: 'canvas' | 'svg' } = {},
  initialViewport = { scale: 1, offsetX: 0, offsetY: 0 },
): Fixture {
  const controller = createCanvasController({
    registry: demoRegistry(),
    initialGraph: demoGraph(),
    initialViewport,
  });
  controller.viewSize.set(CANVAS); // 画布尺寸发布（缺省自量面：视口矩形按真实容器走）
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(Minimap, { target, props: { controller, ...props } });
  flushSync();
  return {
    controller,
    target,
    root: target.querySelector('[data-fl-minimap]')!,
    context: (globalThis as { __fakeMinimapContext?: FakeContext }).__fakeMinimapContext!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

function clears(f: Fixture): number {
  return f.context.calls.filter((call) => call.startsWith('clearRect(')).length;
}

function firePointer(f: Fixture, type: 'pointerdown' | 'pointerup', at: { x: number; y: number }) {
  f.root.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      button: 0,
    }),
  );
  flushSync();
}

describe('Minimap Canvas 位图（票 06）', () => {
  it('默认 canvas：单张位图 + 视口 overlay，无逐节点/逐边 DOM', () => {
    const f = mountMinimap();
    try {
      const canvas = f.target.querySelector('[data-fl-minimap-canvas]') as HTMLCanvasElement;
      expect(canvas).not.toBeNull();
      expect(canvas.style.width).toBe('200px');
      expect(canvas.style.height).toBe('140px');
      expect(canvas.width).toBe(200);
      expect(canvas.height).toBe(140);
      expect(f.target.querySelectorAll('[data-fl-minimap-node]')).toHaveLength(0);
      expect(f.target.querySelectorAll('[data-fl-minimap-edge]')).toHaveLength(0);
      expect(f.target.querySelector('[data-fl-minimap-viewport]')).not.toBeNull();
      expect(clears(f)).toBe(1); // 挂载首画恰一次
      expect(f.context.calls.filter((c) => c.startsWith('rect(')).length).toBe(4); // 组框+3 节点
    } finally {
      f.teardown();
    }
  });

  it('视口变化只更新 overlay（底图零重画）；图变化才重画底图', () => {
    const f = mountMinimap();
    try {
      const rect = f.target.querySelector('[data-fl-minimap-viewport]')!;
      const before = rect.getAttribute('x');
      expect(clears(f)).toBe(1);
      f.controller.setViewport({ scale: 1, offsetX: 1000, offsetY: 500 });
      flushSync();
      expect(Number(rect.getAttribute('x'))).not.toBe(Number(before));
      expect(clears(f)).toBe(1); // 平移/缩放不动位图
      f.controller.moveNode('a', 500, 500);
      flushSync();
      expect(clears(f)).toBe(2); // 图变化 → 重画底图
    } finally {
      f.teardown();
    }
  });

  it('点击定心保持当前倍率（2x 导航后 scale 不变）', () => {
    const initialViewport = { scale: 2, offsetX: 0, offsetY: 0 };
    const f = mountMinimap({}, initialViewport);
    try {
      const p = minimapModel(
        { registry: f.controller.registry, subgraphs: f.controller.getState().subgraphs },
        f.controller.getState(),
        initialViewport,
        { canvas: CANVAS, box: BOX },
      ).projection;
      firePointer(f, 'pointerdown', { x: 60, y: 40 });
      const g = miniToGraph(p, { x: 60, y: 40 });
      expect(f.controller.getViewport()).toEqual({
        scale: 2,
        offsetX: g.x - 800 / 4,
        offsetY: g.y - 600 / 4,
      });
    } finally {
      f.teardown();
    }
  });

  it('stats 开启：悬浮出现计数/注册表 label/总数，离开消失', () => {
    const f = mountMinimap({ stats: true });
    try {
      expect(f.target.querySelector('[data-fl-minimap-stats]')).toBeNull();
      f.root.dispatchEvent(new MouseEvent('pointerenter', { bubbles: false }));
      flushSync();
      const stats = f.target.querySelector('[data-fl-minimap-stats]')!;
      expect(stats.textContent).toContain('共 3 个节点');
      const step = f.target.querySelector('[data-fl-minimap-stats-row="step"]')!;
      const review = f.target.querySelector('[data-fl-minimap-stats-row="review"]')!;
      expect(step.textContent).toBe('步骤 2');
      expect(review.textContent).toBe('审查 1');
      expect(getComputedStyle(stats).pointerEvents).toBe('none'); // 非交互 overlay
      f.root.dispatchEvent(new MouseEvent('pointerleave', { bubbles: false }));
      flushSync();
      expect(f.target.querySelector('[data-fl-minimap-stats]')).toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('stats 缺省关闭：悬浮也不出统计层', () => {
    const f = mountMinimap();
    try {
      f.root.dispatchEvent(new MouseEvent('pointerenter', { bubbles: false }));
      flushSync();
      expect(f.target.querySelector('[data-fl-minimap-stats]')).toBeNull();
    } finally {
      f.teardown();
    }
  });
});
