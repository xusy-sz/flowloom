// @vitest-environment jsdom
// CanvasView 2D 基础边层挂载缝（票 18，spec §4.15）：canvas 档简单边轨道 path
// 撤离（DOM 路径数下降）而箭头保留；选中/悬停提升回 SVG；中继边/宿主内容槽等
// 复杂边恒走 SVG；2D 上下文缺席（jsdom 缺省）与超 8M 位图上限自动回退；图/序列化/
// semanticHash 零变化。真 2D 绘制用假 context（规约 §5：Canvas 2D 不可用用 fake
// context 或只测模型）。
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import {
  addEdge,
  addNode,
  createGraph,
  insertReroute,
  semanticHash,
  toUiFormat,
} from '../kernel/index';
import type { CanvasGraphState } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import type { EdgeComponent } from './edge-components';
import type { EdgeCanvasPaintContext } from './edge-layer-canvas';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller-types';
import CanvasView from './CanvasView.svelte';
import EdgeContentProbe from '../../fixtures/EdgeContentProbe.svelte';

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出', typeId: 'num' }],
  },
]);

/** a(0,0)/b(300,0)/c(600,0)/d(0,200)：e1=a→b、e2=b→c 简单；e3=a→d 带中继点。 */
function demoGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 300, y: 0, data: {} });
  graph = addNode(graph, { id: 'c', typeId: 'step', x: 600, y: 0, data: {} });
  graph = addNode(graph, { id: 'd', typeId: 'step', x: 0, y: 200, data: {} });
  graph = addEdge(graph, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  graph = addEdge(graph, {
    id: 'e2',
    from: { nodeId: 'b', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
  });
  graph = addEdge(graph, {
    id: 'e3',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'd', portId: 'in' },
  });
  return insertReroute(graph, 'e3', 0, { x: 40, y: 160 });
}

/** 记录 stroke 的假 2D 上下文（只实现绘制面用到的成员）。 */
function fakeContext(): EdgeCanvasPaintContext & { strokes: string[] } {
  const strokes: string[] = [];
  return {
    lineWidth: 0,
    strokeStyle: '',
    setTransform: () => {},
    clearRect: () => {},
    stroke: (path?: unknown) =>
      strokes.push(String((path as { d?: string } | undefined)?.d ?? path)),
    strokes,
  };
}

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  teardown: () => void;
}

type LayerProps = {
  edgeLayer?: 'svg' | 'canvas' | 'auto';
  edgeComponent?: EdgeComponent;
};

function mountCanvas(props: LayerProps = {}, viewSize = { width: 1200, height: 800 }): Mounted {
  const controller = createCanvasController({ registry, initialGraph: demoGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller, ...props } });
  flushSync();
  controller.viewSize.set(viewSize); // 发布后 canvas 档才可判定（jsdom 自量恒 0×0）
  flushSync();
  return {
    controller,
    target,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

function tracks(target: HTMLElement): string[] {
  return [...target.querySelectorAll('[data-fl-edge]')].map(
    (el) => el.getAttribute('data-fl-edge') ?? '',
  );
}

function arrows(target: HTMLElement): number {
  return target.querySelectorAll('[data-fl-arrow]').length;
}

function canvasEl(target: HTMLElement): HTMLCanvasElement | null {
  return target.querySelector('[data-fl-edge-canvas]');
}

let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
let originalPath2D: typeof Path2D | undefined;
let originalDpr: number;

/** canvas 档环境：2D 构造器+真实 getContext 假件+Path2D 一并补齐（缺一即回退）。 */
function enableCanvasEnv(): { strokes: string[] } {
  const fake = fakeContext();
  HTMLCanvasElement.prototype.getContext = ((type: string) =>
    type === '2d' ? fake : null) as typeof HTMLCanvasElement.prototype.getContext;
  (globalThis as Record<string, unknown>).CanvasRenderingContext2D = function FakeContext() {};
  class FakePath2D {
    constructor(readonly d: string) {}
  }
  (globalThis as Record<string, unknown>).Path2D = FakePath2D;
  return fake;
}

beforeEach(() => {
  originalGetContext = HTMLCanvasElement.prototype.getContext;
  originalPath2D = (globalThis as { Path2D?: typeof Path2D }).Path2D;
  originalDpr = window.devicePixelRatio;
});

afterEach(() => {
  HTMLCanvasElement.prototype.getContext = originalGetContext;
  delete (globalThis as Record<string, unknown>).CanvasRenderingContext2D;
  (globalThis as Record<string, unknown>).Path2D = originalPath2D;
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: originalDpr });
});

describe('2D 基础边层（票 18）', () => {
  it('缺省 svg：全部边轨道走 SVG，无 canvas 元素（1.34.0 行为不变）', () => {
    enableCanvasEnv();
    const f = mountCanvas();
    try {
      expect(canvasEl(f.target)).toBeNull();
      expect(tracks(f.target).sort()).toEqual(['e1', 'e2', 'e3']);
      expect(arrows(f.target)).toBe(3);
    } finally {
      f.teardown();
    }
  });

  it('canvas 档：简单边轨道 path 撤离、箭头保留；中继边仍走 SVG', () => {
    const fake = enableCanvasEnv();
    const f = mountCanvas({ edgeLayer: 'canvas' });
    try {
      const canvas = canvasEl(f.target)!;
      expect(canvas).not.toBeNull();
      expect(canvas.width).toBe(1200);
      expect(canvas.height).toBe(800);
      expect(canvas.getAttribute('data-fl-canvas-edge-count')).toBe('2');
      expect(tracks(f.target)).toEqual(['e3']); // 简单边无 SVG 轨道（DOM 路径数下降）
      expect(arrows(f.target)).toBe(3); // 箭头仍由 SVG 负责
      expect(fake.strokes.length).toBeGreaterThan(0); // 假 context 收到批量描边
      expect(fake.strokes.join(' ')).toContain('M 160 34'); // e1 起点锚
      expect(fake.strokes.join(' ')).toContain('M 460 34'); // e2 起点锚
    } finally {
      f.teardown();
    }
  });

  it('平移不重建路径缓存（几何修订不变）；节点移动才重建', () => {
    enableCanvasEnv();
    const f = mountCanvas({ edgeLayer: 'canvas' });
    try {
      const reads = () => canvasEl(f.target)!.getAttribute('data-fl-canvas-rebuilds') ?? '0';
      const before = Number(reads());
      for (let i = 0; i < 12; i += 1) {
        f.controller.setViewport({ scale: 1, offsetX: i * 40, offsetY: i * 20 });
        flushSync();
      }
      expect(Number(reads())).toBe(before);
      f.controller.moveNode('a', 12, 8);
      flushSync();
      expect(Number(reads())).toBe(before + 1);
    } finally {
      f.teardown();
    }
  });

  it('选中边提升回 SVG（data 钩子/光晕照旧）；改选后回落 canvas', () => {
    enableCanvasEnv();
    const f = mountCanvas({ edgeLayer: 'canvas' });
    try {
      expect(f.controller.selectEdge('e1')).toBe(true);
      flushSync();
      expect(tracks(f.target)).toEqual(['e1', 'e3']);
      expect(canvasEl(f.target)!.getAttribute('data-fl-canvas-edge-count')).toBe('1');
      expect(f.target.querySelector('[data-fl-edge="e1"][data-fl-edge-selected]')).not.toBeNull();
      f.controller.selectEdge('e2');
      flushSync();
      expect(tracks(f.target)).toEqual(['e2', 'e3']);
      expect(canvasEl(f.target)!.getAttribute('data-fl-canvas-edge-count')).toBe('1');
    } finally {
      f.teardown();
    }
  });

  it('2D 上下文缺席（jsdom 缺省）：自动回退 SVG，轨道全量保留', () => {
    const f = mountCanvas({ edgeLayer: 'canvas' });
    try {
      expect(canvasEl(f.target)).toBeNull();
      expect(tracks(f.target).sort()).toEqual(['e1', 'e2', 'e3']);
      expect(arrows(f.target)).toBe(3);
    } finally {
      f.teardown();
    }
  });

  it('超 8M 像素位图：自动回退 SVG（4K×DPR1 视口）', () => {
    enableCanvasEnv();
    const f = mountCanvas({ edgeLayer: 'canvas' }, { width: 4000, height: 3000 });
    try {
      expect(canvasEl(f.target)).toBeNull();
      expect(tracks(f.target).sort()).toEqual(['e1', 'e2', 'e3']);
    } finally {
      f.teardown();
    }
  });

  it('DPR 2：位图按设备像素放大（CSS 尺寸仍 1200×800）', () => {
    enableCanvasEnv();
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
    const f = mountCanvas({ edgeLayer: 'canvas' });
    try {
      const canvas = canvasEl(f.target)!;
      expect(canvas.width).toBe(2400);
      expect(canvas.height).toBe(1600);
      expect(canvas.style.width).toBe('1200px');
      expect(canvas.style.height).toBe('800px');
    } finally {
      f.teardown();
    }
  });

  it('auto 档：简单边数低于阈值时保持 SVG', () => {
    enableCanvasEnv();
    const f = mountCanvas({ edgeLayer: 'auto' });
    try {
      expect(canvasEl(f.target)).toBeNull();
      expect(tracks(f.target).sort()).toEqual(['e1', 'e2', 'e3']);
    } finally {
      f.teardown();
    }
  });

  it('宿主内容槽存在：全部边复杂，canvas 档零位图零轨道撤离', () => {
    enableCanvasEnv();
    const f = mountCanvas({ edgeLayer: 'canvas', edgeComponent: EdgeContentProbe });
    try {
      expect(canvasEl(f.target)).toBeNull();
      expect(tracks(f.target).sort()).toEqual(['e1', 'e2', 'e3']);
    } finally {
      f.teardown();
    }
  });

  it('渲染旁挂零图面影响：图/序列化/semanticHash/undo 与挂载前一致', () => {
    enableCanvasEnv();
    const controller = createCanvasController({ registry, initialGraph: demoGraph() });
    const before = semanticHash(toUiFormat(controller.getState(), controller.getViewport()));
    const target = document.createElement('div');
    document.body.appendChild(target);
    const instance = mount(CanvasView, { target, props: { controller, edgeLayer: 'canvas' } });
    flushSync();
    controller.viewSize.set({ width: 1200, height: 800 });
    flushSync();
    controller.setViewport({ scale: 1.5, offsetX: -40, offsetY: 12 });
    flushSync();
    try {
      expect(semanticHash(toUiFormat(controller.getState(), controller.getViewport()))).toBe(
        before,
      );
      expect(
        toUiFormat(controller.getState(), controller.getViewport()).semantic.edges,
      ).toHaveLength(3);
      expect(controller.canUndo()).toBe(false);
      expect(target.querySelector('[data-fl-edge-count]')?.getAttribute('data-fl-edge-count')).toBe(
        '3',
      );
    } finally {
      unmount(instance);
      target.remove();
    }
  });
});
