// @vitest-environment jsdom
// 低配档宿主内容槽（票 17，spec §4.16）：content 型声明 lowTier:'content' 时低配档
// 仍挂内容组件并收 lod:'low'（缩略图归宿主）；缺省 block 保持根零子树（1.34.0）；
// default 型声明 content 无效；选中/fullIds 回全量照旧；渲染旁挂零图写零快照。
import { describe, expect, it } from 'vitest';
import { clickAt } from '../../fixtures/lod-view';
import LodContentProbe from '../../fixtures/LodContentProbe.svelte';
import { lowTierGraph, mountLowTier } from '../../fixtures/low-tier-content';

const LOW = { scale: 0.2, offsetX: 0, offsetY: 0 };
const COMPONENTS = { thumb: LodContentProbe, still: LodContentProbe };

describe('低配档内容槽判定矩阵', () => {
  it('声明 content 的内容型挂组件收 lod:low；缺省 block 与非内容型仍零子树', () => {
    const graph = lowTierGraph();
    const m = mountLowTier({ graph, lod: true, viewport: LOW, nodeComponents: COMPONENTS });
    try {
      expect(m.lodOf('t')).toBe('low');
      const probe = m.probeOf('t');
      expect(probe?.getAttribute('data-fl-lod-content-tier')).toBe('low');
      // 低配档无标题条，缩略图铺满整个节点盒（320×240）
      expect(probe?.getAttribute('data-fl-lod-content-width')).toBe('320');
      expect(probe?.getAttribute('data-fl-lod-content-height')).toBe('240');
      expect(m.node('t')?.querySelector('[data-fl-node-header]')).toBeNull();
      expect(m.node('t')?.querySelector('[data-fl-node-content]')).not.toBeNull();
      // 缺省 block：内容型也不挂组件，根零子树（1.34.0 逐字）
      expect(m.lodOf('s')).toBe('low');
      expect(m.node('s')?.childElementCount).toBe(0);
      expect(m.probeOf('s')).toBeNull();
      // default 型声明 content 无效（槽只属于内容档）
      expect(m.lodOf('p')).toBe('low');
      expect(m.node('p')?.childElementCount).toBe(0);
      expect(m.probeOf('p')).toBeNull();
      expect(m.target.querySelectorAll('[data-fl-lod-content]')).toHaveLength(1);
      // 渲染旁挂：节点载荷零新增字段、零快照（lowTier 不进图/undo）
      const state = m.controller.getState();
      expect(state.nodes).toEqual(graph.nodes);
      expect(state.nodes.every((node) => !('lowTier' in node))).toBe(true);
      expect(m.controller.canUndo()).toBe(false);
    } finally {
      m.teardown();
    }
  });
});

describe('回全量规则照旧', () => {
  it('选中低配内容槽节点 → full（标题条+内容 lod:full）；取消选中回 low 缩略', () => {
    const m = mountLowTier({ lod: true, viewport: LOW, nodeComponents: COMPONENTS });
    try {
      clickAt(m.target, 5, 5);
      expect(m.lodOf('t')).toBe('full');
      expect(m.node('t')?.querySelector('[data-fl-node-header]')).not.toBeNull();
      expect(m.probeOf('t')?.getAttribute('data-fl-lod-content-tier')).toBe('full');
      clickAt(m.target, 300, 300);
      expect(m.lodOf('t')).toBe('low');
      expect(m.node('t')?.childElementCount).toBeGreaterThan(0);
      expect(m.probeOf('t')?.getAttribute('data-fl-lod-content-tier')).toBe('low');
    } finally {
      m.teardown();
    }
  });

  it('宿主 fullIds 照旧回全量：点名内容槽型 → full，未点名保持 low 缩略', () => {
    const named = mountLowTier({
      lod: { fullIds: ['t'] },
      viewport: LOW,
      nodeComponents: COMPONENTS,
    });
    const control = mountLowTier({
      lod: { fullIds: ['s'] },
      viewport: LOW,
      nodeComponents: COMPONENTS,
    });
    try {
      expect(named.lodOf('t')).toBe('full');
      expect(named.probeOf('t')?.getAttribute('data-fl-lod-content-tier')).toBe('full');
      expect(named.lodOf('s')).toBe('low');
      expect(named.node('s')?.childElementCount).toBe(0);
      // 缺省 block 型点名回全量（既有行为），内容槽型保持 low 缩略
      expect(control.lodOf('s')).toBe('full');
      expect(control.probeOf('s')?.getAttribute('data-fl-lod-content-tier')).toBe('full');
      expect(control.lodOf('t')).toBe('low');
      expect(control.probeOf('t')?.getAttribute('data-fl-lod-content-tier')).toBe('low');
    } finally {
      named.teardown();
      control.teardown();
    }
  });
});
