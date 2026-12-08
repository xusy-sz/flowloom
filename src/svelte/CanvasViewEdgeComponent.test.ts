// @vitest-environment jsdom
// CanvasView 自定义边内容单槽（票 15，spec §4.6/D2）：edgeComponent 收
// {edge, selected, hovered, scale} 且渲染在库路径之后；库仍画路径/箭头与
// data-fl-edge-selected/hover 钩子；边带 data 不改变命中/选中/删除/导出语义；
// 不传槽=零新增 DOM（1.34.0 缺省不变）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../kernel/index';
import type { CanvasGraphState } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller-types';
import CanvasView from './CanvasView.svelte';
import EdgeContentProbe from '../../fixtures/EdgeContentProbe.svelte';

const registry = createNodeRegistry([
  {
    typeId: 't',
    label: 'T',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

const EDGE_DATA = { kind: 'condition', label: '若' };

/** a(0,0)/b(200,0)/c(400,0)：e1=a→b 带 data（中点 180,34）、e2=b→c 无 data。 */
function demoGraph(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  g = addNode(g, { id: 'c', typeId: 't', x: 400, y: 0, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
    data: EDGE_DATA,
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
  path: (id: string) => HTMLElement | null;
  content: (id: string) => HTMLElement | null;
  fixture: (id: string) => HTMLElement | null;
  teardown: () => void;
}

function mountCanvas(edgeComponent?: typeof EdgeContentProbe): Mounted {
  const controller = createCanvasController({ registry, initialGraph: demoGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, {
    target,
    props: edgeComponent === undefined ? { controller } : { controller, edgeComponent },
  });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    path: (id) => target.querySelector(`[data-fl-edge="${id}"]`),
    content: (id) => target.querySelector(`[data-fl-edge-content="${id}"]`),
    fixture: (id) => target.querySelector(`[data-fl-edge-fixture="${id}"]`),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

function firePointer(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

function clickAt(f: Mounted, x: number, y: number): void {
  firePointer(f.canvas, 'pointerdown', { button: 0, clientX: x, clientY: y });
  firePointer(f.canvas, 'pointerup', { clientX: x, clientY: y });
  flushSync();
}

describe('CanvasView.edgeComponent 单槽（票 15）', () => {
  it('不传槽=零新增 DOM（1.34.0 缺省不变）', () => {
    const f = mountCanvas();
    try {
      expect(f.content('e1')).toBeNull();
      expect(f.target.querySelector('[data-fl-edge-fixture]')).toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('每条边都挂槽；edge 带原始 data，无 data 边 data=undefined；渲染在路径之后', () => {
    const f = mountCanvas(EdgeContentProbe);
    try {
      expect(f.content('e1')).not.toBeNull();
      expect(f.content('e2')).not.toBeNull();
      expect(f.fixture('e1')!.getAttribute('data-fl-edge-fixture-data')).toBe(
        JSON.stringify(EDGE_DATA),
      );
      expect(f.fixture('e2')!.getAttribute('data-fl-edge-fixture-data')).toBe('');
      const path = f.path('e1')!;
      const content = f.content('e1')!;
      expect(path.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      f.teardown();
    }
  });

  it('props 贯通：selected/hovered 与库 data 钩子同源；scale=当前镜头缩放', () => {
    const f = mountCanvas(EdgeContentProbe);
    try {
      expect(f.fixture('e1')!.getAttribute('data-fl-edge-fixture-scale')).toBe('1');
      clickAt(f, 180, 34);
      expect(f.fixture('e1')!.getAttribute('data-fl-edge-fixture-selected')).toBe('true');
      expect(f.fixture('e2')!.getAttribute('data-fl-edge-fixture-selected')).toBe('false');
      expect(f.path('e1')!.hasAttribute('data-fl-edge-selected')).toBe(true);

      firePointer(f.canvas, 'pointermove', { clientX: 180, clientY: 34 });
      flushSync();
      expect(f.fixture('e1')!.getAttribute('data-fl-edge-fixture-hovered')).toBe('true');
      expect(f.path('e1')!.hasAttribute('data-fl-edge-hover')).toBe(true);

      f.controller.setViewport({ scale: 2, offsetX: 0, offsetY: 0 });
      flushSync();
      expect(f.fixture('e1')!.getAttribute('data-fl-edge-fixture-scale')).toBe('2');
    } finally {
      f.teardown();
    }
  });

  it('带 data 的边命中/选中/删除/导出语义不变：Delete 一张快照 undo 后 data 复原', () => {
    const f = mountCanvas(EdgeContentProbe);
    try {
      clickAt(f, 180, 34);
      expect([...(f.controller.getSelectionState().edges ?? [])]).toEqual(['e1']);
      expect(() => f.controller.exportSVG()).not.toThrow();
      expect(f.controller.exportSVG()).toContain('e1');

      f.canvas.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
      );
      flushSync();
      expect(f.controller.getState().edges.map((e) => e.id)).toEqual(['e2']);
      expect(f.content('e1')).toBeNull();
      expect(f.controller.undo()).toBe(true);
      flushSync();
      expect(f.controller.getState().edges.find((e) => e.id === 'e1')?.data).toEqual(EDGE_DATA);
      expect(f.fixture('e1')!.getAttribute('data-fl-edge-fixture-data')).toBe(
        JSON.stringify(EDGE_DATA),
      );
    } finally {
      f.teardown();
    }
  });
});
