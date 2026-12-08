// @vitest-environment jsdom
// Minimap 回退与显式 SVG（票 06）：jsdom 无 2D context（getContext null）——缺省
// canvas 自动回退旧逐节点 SVG；显式 renderMode='svg' 恒走旧 DOM；统计悬浮独立于
// 渲染模式（回退面也可见）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import Minimap from './Minimap.svelte';

interface Fixture {
  controller: ReturnType<typeof createCanvasController>;
  target: HTMLElement;
  root: HTMLElement;
  teardown: () => void;
}

function demoGraph() {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 'review', x: 400, y: 200, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return {
    ...g,
    groups: [{ id: 'g1', memberIds: ['a'], x: -20, y: -20, width: 200, height: 100 }],
  };
}

function mountMinimap(props: { stats?: boolean; renderMode?: 'canvas' | 'svg' } = {}): Fixture {
  const controller = createCanvasController({
    registry: createNodeRegistry([
      { typeId: 'step', label: '步骤', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
      { typeId: 'review', label: '审查', inputs: [], outputs: [{ portId: 'out', label: '出' }] },
    ]),
    initialGraph: demoGraph(),
    initialViewport: { scale: 1, offsetX: 0, offsetY: 0 },
  });
  controller.viewSize.set({ width: 800, height: 600 }); // 显式画布尺寸（投影域含相机）
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(Minimap, { target, props: { controller, ...props } });
  flushSync();
  return {
    controller,
    target,
    root: target.querySelector('[data-fl-minimap]')!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

describe('Minimap 回退面（票 06）', () => {
  it('缺省 canvas 但 getContext null → 自动回退逐节点 SVG（无 canvas 元素）', () => {
    const f = mountMinimap();
    try {
      expect(f.target.querySelector('[data-fl-minimap-canvas]')).toBeNull();
      expect(f.target.querySelector('[data-fl-minimap-node="a"]')).not.toBeNull();
      expect(f.target.querySelector('[data-fl-minimap-edge="e1"]')).not.toBeNull();
      expect(f.target.querySelector('[data-fl-minimap-group="g1"]')).not.toBeNull();
      expect(f.target.querySelector('[data-fl-minimap-viewport]')).not.toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('显式 renderMode="svg" 保持旧逐节点 DOM（即使 canvas 可用也走旧路）', () => {
    const f = mountMinimap({ renderMode: 'svg' });
    try {
      expect(f.target.querySelector('[data-fl-minimap-canvas]')).toBeNull();
      expect(f.target.querySelectorAll('[data-fl-minimap-node]')).toHaveLength(2);
      expect(f.target.querySelector('[data-fl-minimap-edge="e1"]')).not.toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('回退面 stats 悬浮：按 typeId 计数、label 取注册表、总计可见', () => {
    const f = mountMinimap({ stats: true });
    try {
      expect(f.target.querySelector('[data-fl-minimap-stats]')).toBeNull();
      f.root.dispatchEvent(new MouseEvent('pointerenter', { bubbles: false }));
      flushSync();
      expect(f.target.querySelector('[data-fl-minimap-stats-total]')!.textContent).toBe(
        '共 2 个节点',
      );
      expect(f.target.querySelector('[data-fl-minimap-stats-row="step"]')!.textContent).toBe(
        '步骤 1',
      );
      expect(f.target.querySelector('[data-fl-minimap-stats-row="review"]')!.textContent).toBe(
        '审查 1',
      );
    } finally {
      f.teardown();
    }
  });
});
