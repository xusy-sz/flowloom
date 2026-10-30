// @vitest-environment jsdom
// CanvasView 缩放档低配 DOM 缝（票 20，19 §3/§5/§8B）：3000 节点、1280×800、
// scale 0.2、cull+lod 开——逐节点 data-fl-lod、低配根零子树、内容组件/徽章/进度/
// 端口行/widget 行/chevron 零挂载、边骨架（路径逐边、无箭头/中继点/端口点/桥、
// detectEdgeJumps 不执行）、挂载数仍等于剔除结果、不传 lod 零变化。
import { describe, expect, it, vi } from 'vitest';
import { visibleGraphRect, visibleNodes } from '../kernel/index';
import * as edgeJumpModule from './edge-jump';
import {
  bigGraph,
  crossGraph,
  lodRegistry,
  mixedGraph,
  mountLodView,
} from '../../fixtures/lod-view';
import ContentFixture from '../../fixtures/ContentFixture.svelte';

const LOW_VIEWPORT = { scale: 0.2, offsetX: 0, offsetY: 0 };

/** 纯剔除结果（09 口径：overscan 200 屏幕 px，闭区间）——成员与档位正交的对照面。 */
function cullCount(graph: ReturnType<typeof bigGraph>): number {
  const rect = visibleGraphRect(LOW_VIEWPORT, { width: 1280, height: 800 }, 200)!;
  return visibleNodes({ registry: lodRegistry(), subgraphs: graph.subgraphs }, graph.nodes, rect)
    .length;
}

describe('低配档 DOM（3000 节点 / scale 0.2 / cull+lod）', () => {
  it('逐节点 low + 根零子树 + 内容/徽章/进度/行块/chevron 零挂载', () => {
    const graph = bigGraph();
    const m = mountLodView({
      graph,
      lod: true,
      cull: true,
      viewport: LOW_VIEWPORT,
      nodeComponents: { shot: ContentFixture },
      nodeStates: { n0: { data: { status: 'running' }, vars: { progress: 50 } } },
      focus: { nodes: ['n0'], dim: { nodes: ['n1'] } },
      readOnly: true,
    });
    try {
      const mounted = m.canvas.getAttribute('data-fl-mounted-node-count');
      expect(Number(mounted)).toBe(m.target.querySelectorAll('.fl-node').length);
      expect(Number(mounted)).toBe(cullCount(graph));
      expect(Number(mounted)).toBeGreaterThan(500);
      const nodes = [...m.target.querySelectorAll('.fl-node')];
      expect(nodes.every((n) => n.getAttribute('data-fl-lod') === 'low')).toBe(true);
      expect(nodes.every((n) => n.classList.contains('fl-node-lod-low'))).toBe(true);
      expect(nodes.every((n) => n.childElementCount === 0)).toBe(true);
      expect(m.target.querySelectorAll('[data-fl-node-content]')).toHaveLength(0);
      expect(m.target.querySelectorAll('[data-fl-content-fixture]')).toHaveLength(0);
      expect(m.target.querySelectorAll('[data-fl-node-badge]')).toHaveLength(0);
      expect(m.target.querySelectorAll('[data-fl-node-progress]')).toHaveLength(0);
      expect(m.target.querySelectorAll('[data-fl-port-label]')).toHaveLength(0);
      expect(m.target.querySelectorAll('[data-fl-widget]')).toHaveLength(0);
      expect(m.target.querySelectorAll('[data-fl-collapse]')).toHaveLength(0);
      // 根契约照落：几何/身份/类别色/状态属性 / focus-dim / 只读画布根
      const n0 = m.node('n0')!;
      expect(n0.getAttribute('role')).toBe('group');
      expect(n0.id.endsWith('-n0')).toBe(true);
      expect(n0.getAttribute('aria-label')).toBeTruthy();
      expect(n0.getAttribute('data-fl-chrome')).toBe('content');
      expect(n0.style.getPropertyValue('--fl-node-cat')).toBe('#0ea5e9');
      expect(n0.style.width).toBe('320px');
      expect(n0.getAttribute('data-fl-state-status')).toBe('running');
      expect(n0.getAttribute('data-fl-focus')).toBe('');
      expect(m.node('n1')?.getAttribute('data-fl-dim')).toBe('');
      expect(m.canvas.getAttribute('data-fl-read-only')).toBe('true');
    } finally {
      m.teardown();
    }
  }, 45000);

  it('低配边骨架：路径逐边保留，无箭头/中继点/端口点/桥且不跑 detectEdgeJumps', () => {
    const spy = vi.spyOn(edgeJumpModule, 'detectEdgeJumps');
    const m = mountLodView({
      graph: bigGraph(),
      lod: true,
      cull: true,
      viewport: LOW_VIEWPORT,
      edgeJump: true,
    });
    try {
      expect(spy).not.toHaveBeenCalled();
      const edgeCount = Number(m.edgesSvg()?.getAttribute('data-fl-mounted-edge-count'));
      const paths = m.target.querySelectorAll('[data-fl-edge]');
      expect(paths.length).toBe(edgeCount);
      expect(paths.length).toBeGreaterThan(1000);
      expect(m.edgesSvg()?.getAttribute('data-fl-lod')).toBe('low');
      expect(m.target.querySelectorAll('[data-fl-arrow]')).toHaveLength(0);
      expect(m.target.querySelectorAll('[data-fl-reroute]')).toHaveLength(0);
      expect(m.target.querySelectorAll('.fl-port')).toHaveLength(0);
    } finally {
      m.teardown();
      spy.mockRestore();
    }
  }, 45000);

  it('无桥 d 与全量档相同（同一图、低配带 edgeJump）', () => {
    const graph = crossGraph();
    const low = mountLodView({
      graph,
      lod: true,
      viewport: LOW_VIEWPORT,
      edgeJump: true,
      edgeShape: 'straight',
    });
    const full = mountLodView({
      graph,
      lod: true,
      viewport: { scale: 0.8, offsetX: 0, offsetY: 0 },
      edgeJump: false,
      edgeShape: 'straight',
    });
    try {
      expect(low.lodOf('a')).toBe('low');
      expect(full.lodOf('a')).toBe('full');
      expect(low.edge('e2')?.getAttribute('d')).toBe(full.edge('e2')?.getAttribute('d'));
    } finally {
      low.teardown();
      full.teardown();
    }
  });
});

function mountedCount(canvas: HTMLElement): number {
  return Number(canvas.getAttribute('data-fl-mounted-node-count'));
}

describe('不传 lod：既有 DOM 零变化', () => {
  it('无任何 data-fl-lod；行块/内容照旧；挂载数与 lod 开一致', () => {
    const graph = mixedGraph();
    const m = mountLodView({
      graph,
      viewport: LOW_VIEWPORT,
      nodeComponents: { shot: ContentFixture },
    });
    const logging = mountLodView({
      graph,
      lod: true,
      viewport: LOW_VIEWPORT,
      nodeComponents: { shot: ContentFixture },
    });
    try {
      expect(m.target.querySelectorAll('[data-fl-lod]')).toHaveLength(0);
      expect(m.lodOf('a')).toBeNull();
      expect(m.node('a')?.querySelector('[data-fl-node-content]')).not.toBeNull();
      expect(m.node('b')?.querySelector('[data-fl-widget]')).not.toBeNull();
      expect(m.node('b')?.querySelector('[data-fl-port-label]')).not.toBeNull();
      expect(mountedCount(m.canvas)).toBe(mountedCount(logging.canvas));
      expect(logging.lodOf('a')).toBe('low');
      expect(logging.node('a')?.childElementCount).toBe(0);
    } finally {
      m.teardown();
      logging.teardown();
    }
  });
});
