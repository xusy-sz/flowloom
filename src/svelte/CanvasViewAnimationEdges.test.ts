// @vitest-environment jsdom
// 边生长挂载缝（票 12，05 §5）：端点档弧长前缀逐帧重写 `d` 并在收尾写回整条
// `d`；dash 档 pathLength/dasharray/dashoffset 揭示与撤净；`edgeJump` 时端点档
// 退化为 dash。真手感归 06 原型。
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import { mountController, mountView, waitFor } from '../../fixtures/animation-view';

describe('边生长（05 §5：端点档 / dash 档 / 箭头）', () => {
  const edgeAdd = {
    edges: {
      upsert: [
        { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'a', portId: 'in' } },
      ],
    },
  };

  it('端点档：逐帧写 d 前缀，收尾写回整条 d、撤净箭头 inline opacity', async () => {
    const view = mountView(mountController(), {
      entryDelay: 0,
      edge: { duration: 300 },
      node: { duration: 0 },
      camera: { enabled: false },
    });
    try {
      const pending = view.controller.applyExternal(edgeAdd, { animate: true });
      flushSync();
      const path = view.edge('e2')!;
      const arrow = view.target.querySelector('[data-fl-arrow="e2"]') as SVGElement;
      const full = path.getAttribute('d')!;
      await waitFor(() => {
        const current = path.getAttribute('d') ?? '';
        return current.length > 0 && current !== full;
      });
      const partial = path.getAttribute('d')!;
      expect(partial.startsWith('M ')).toBe(true);
      expect(Number(arrow.style.opacity)).toBeGreaterThanOrEqual(0);
      expect(Number(arrow.style.opacity)).toBeLessThanOrEqual(1);
      await expect(pending).resolves.toEqual({ completed: true });
      expect(path.getAttribute('d')).toBe(full);
      expect(arrow.style.opacity).toBe('');
    } finally {
      view.teardown();
    }
  });

  it('dash 档：pathLength/dasharray/dashoffset 揭示，收尾撤净（DOM 复原）', async () => {
    const view = mountView(mountController(), {
      entryDelay: 0,
      edge: { duration: 200, reveal: 'dash' },
      node: { duration: 0 },
      camera: { enabled: false },
    });
    try {
      const pending = view.controller.applyExternal(edgeAdd, { animate: true });
      flushSync();
      const path = view.edge('e2')!;
      await waitFor(() => path.getAttribute('stroke-dashoffset') !== null);
      expect(path.getAttribute('pathLength')).toBe('1');
      expect(path.getAttribute('stroke-dasharray')).toBe('1 1');
      const offset = Number(path.getAttribute('stroke-dashoffset'));
      expect(offset).toBeGreaterThan(0);
      expect(offset).toBeLessThan(1);
      await expect(pending).resolves.toEqual({ completed: true });
      expect(path.hasAttribute('pathLength')).toBe(false);
      expect(path.hasAttribute('stroke-dasharray')).toBe(false);
      expect(path.hasAttribute('stroke-dashoffset')).toBe(false);
    } finally {
      view.teardown();
    }
  });

  it('edgeJump 开启时端点档退化为 dash（桥弧不被前缀破形）', async () => {
    const view = mountView(
      mountController(),
      {
        entryDelay: 0,
        edge: { duration: 200, reveal: 'endpoint' },
        node: { duration: 0 },
        camera: { enabled: false },
      },
      { edgeJump: true },
    );
    try {
      const pending = view.controller.applyExternal(edgeAdd, { animate: true });
      flushSync();
      const path = view.edge('e2')!;
      await waitFor(() => path.getAttribute('stroke-dashoffset') !== null);
      expect(path.getAttribute('pathLength')).toBe('1');
      await pending;
    } finally {
      view.teardown();
    }
  });
});
