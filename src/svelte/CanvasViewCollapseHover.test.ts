// @vitest-environment jsdom
// 折叠组命中面（票 10 复核 P0，票 21 修正）：隐藏成员的旧矩形不遮住其下方的可见边
// （节点让位只认 hittableNodes）；内部边（两端同属折叠组）不挂载不悬停，跨组边保留
// 并锚定卡片边缘、仍可悬停。jsdom 无 PointerEvent 构造器——MouseEvent 携同型字段
// （CanvasView 系列先例）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { collapseGroup, createGraph, addNode, addEdge, groupNodes } from '../kernel/index';
import type { CanvasGraphState } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);

/** a(0,0)/b(200,0) 成组 g1；left(-200,0)/c(400,0)/d(0,200) 组外。
 * e-visible=left→c（水平 y=24，穿过隐藏成员 a/b 的旧矩形）；
 * e-hidden=a→d（跨组边，保留并锚定折叠卡片边缘）；
 * e-internal=a→b（两端同属折叠组，内部边不挂载）。未注册端口 → 中心锚点回退。 */
function buildGraph(): CanvasGraphState {
  let graph = createGraph();
  for (const [id, x, y] of [
    ['a', 0, 0],
    ['b', 200, 0],
    ['left', -200, 0],
    ['c', 400, 0],
    ['d', 0, 200],
  ] as const) {
    graph = addNode(graph, { id, typeId: 'step', x, y, data: {} });
  }
  const grouped = groupNodes({ registry }, graph, 'g1', ['a', 'b']);
  graph = addEdge(grouped, {
    id: 'e-visible',
    from: { nodeId: 'left', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
  });
  graph = addEdge(graph, {
    id: 'e-hidden',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'd', portId: 'in' },
  });
  graph = addEdge(graph, {
    id: 'e-internal',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  // 直接折叠（不经让位）：保持 c 坐标固定，悬停点按图面常数给。
  return collapseGroup(graph, 'g1');
}

function mountView(): {
  controller: ReturnType<typeof createCanvasController>;
  target: HTMLElement;
  teardown: () => void;
} {
  const controller = createCanvasController({ registry, initialGraph: buildGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller } });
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

function hover(target: HTMLElement, x: number, y: number): string | undefined {
  const canvas = target.querySelector('.fl-canvas')!;
  canvas.dispatchEvent(
    new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
  );
  flushSync();
  const path = target.querySelector('.fl-edges path[data-fl-edge-hover]');
  return path?.getAttribute('data-fl-edge') ?? undefined;
}

describe('折叠组命中面（票 10 复核 P0 / 票 21）', () => {
  it('内部边不挂载不悬停；跨组边保留并锚定卡片边缘、仍可悬停', () => {
    const f = mountView();
    try {
      expect(f.target.querySelector('[data-fl-edge="e-visible"]')).not.toBeNull();
      expect(f.target.querySelector('[data-fl-edge="e-hidden"]')).not.toBeNull();
      expect(f.target.querySelector('[data-fl-edge="e-internal"]')).toBeNull();
      // e-hidden 现从卡片下缘 (80,44) 竖直连到 d 中心 (80,224)；中点可悬停
      expect(hover(f.target, 80, 150)).toBe('e-hidden');
    } finally {
      f.teardown();
    }
  });

  it('隐藏成员不遮可见边：e-visible 穿过 b 旧矩形处仍可悬停', () => {
    const f = mountView();
    try {
      // (280,24) 在隐藏成员 b 的旧矩形内；可见边 e-visible 水平穿过该点。
      expect(hover(f.target, 280, 24)).toBe('e-visible');
    } finally {
      f.teardown();
    }
  });
});
