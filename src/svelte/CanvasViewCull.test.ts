// @vitest-environment jsdom
// CanvasView 视口剔除挂载缝（票 15，吃 09 §6/§7）：挂载数属性与纯函数结果一致、
// 5000 节点压力面、平移回基线、fail-open、组框/边过滤、钉住集（读屏锚点/编辑中/
// 连线与 reroute 手势/宿主 pinnedIds）、动画接缝（零 outro/intro、恰一次 outro）、
// cull 路径零 DOM 测量。真浏览器压力归 playground/cull.html。
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { visibleGraphRect, visibleNodes, type CanvasGraphState } from '../kernel/index';
import {
  CULL_OVERSCAN,
  CULL_SIZE,
  baselineGraph,
  gridGraph,
  mountCulled,
  panTo,
  stepRegistry,
} from '../../fixtures/cull-view';
import { installAnimateProbe, waitFor } from '../../fixtures/animation-view';

function expectedVisible(graph: CanvasGraphState, offsetX = 0, offsetY = 0): number {
  const rect = visibleGraphRect({ scale: 1, offsetX, offsetY }, CULL_SIZE, CULL_OVERSCAN)!;
  return visibleNodes({ registry: stepRegistry(), subgraphs: graph.subgraphs }, graph.nodes, rect)
    .length;
}

function selectByPointer(canvas: HTMLElement, x: number, y: number): void {
  for (const type of ['pointerdown', 'pointerup']) {
    canvas.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }),
    );
  }
}

describe('挂载数属性（data-fl-mounted-*）与纯函数口径一致', () => {
  it('5000 节点网格：挂载数 ≪ 5000 且 === visibleNodes；平移往返回基线（无泄漏/累积）', () => {
    const m = mountCulled({ graph: gridGraph(5000), cull: true });
    try {
      const baseline = m.mountedNodeCount();
      expect(expectedVisible(m.controller.getState())).toBeLessThan(500);
      expect(baseline).toBe(expectedVisible(m.controller.getState()));
      expect(m.canvas.getAttribute('data-fl-node-count')).toBe('5000'); // 图总数语义不变
      panTo(m.controller, 4000, 3000);
      expect(m.mountedNodeCount()).toBe(expectedVisible(m.controller.getState(), 4000, 3000));
      panTo(m.controller, 0, 0);
      expect(m.mountedNodeCount()).toBe(baseline);
    } finally {
      m.teardown();
    }
  }, 30000);

  it('边挂载数在 .fl-edges svg 上 = links.edges.length（圈外边剔除）', () => {
    const m = mountCulled({ cull: true });
    try {
      expect(m.mountedEdgeCount()).toBe(1); // e1 可见；e2 在远区
      expect(m.edge('e1')).not.toBeNull();
      expect(m.edge('e2')).toBeNull();
      panTo(m.controller, 3000, 3000);
      expect(m.mountedEdgeCount()).toBe(1);
      expect(m.edge('e2')).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('不传 cull：挂载数 === 图总数（节点与边）；既有 DOM 行为不变', () => {
    const m = mountCulled();
    try {
      expect(m.mountedNodeCount()).toBe(4);
      expect(m.mountedEdgeCount()).toBe(2);
      expect(m.node('c')).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('fail-open：viewSize 未发布 / 0×0 → 全量挂载；发布后收窄', () => {
    const unpublished = mountCulled({ cull: true, publishSize: false });
    try {
      expect(unpublished.mountedNodeCount()).toBe(4);
    } finally {
      unpublished.teardown();
    }
    const zero = mountCulled({ cull: true, size: { width: 0, height: 0 } });
    try {
      expect(zero.mountedNodeCount()).toBe(4);
      zero.controller.viewSize.set(CULL_SIZE);
      // 槽通知不冲刷 Svelte；触发一次图/视口通知再断言
      panTo(zero.controller, 0, 0);
      expect(zero.mountedNodeCount()).toBe(2); // a/b 可见；c/d 剔除
    } finally {
      zero.teardown();
    }
  });
});

describe('组框与宿主钉住', () => {
  it('组框相交即挂载（不看成员可见性）；圈外组剔除', () => {
    const graph: CanvasGraphState = {
      ...baselineGraph(),
      groups: [
        { id: 'g1', memberIds: [], x: 0, y: 0, width: 200, height: 200 },
        { id: 'g2', memberIds: [], x: 3000, y: 3000, width: 200, height: 200 },
      ],
    };
    const m = mountCulled({ graph, cull: true });
    try {
      expect(m.groups().map((g) => g.getAttribute('data-fl-group'))).toEqual(['g1']);
    } finally {
      m.teardown();
    }
  });

  it('宿主 pinnedIds 同时匹配节点与边 id（圈外照常挂载）', () => {
    const pinned = mountCulled({ cull: { pinnedIds: ['c', 'e2'] } });
    try {
      expect(pinned.node('c')).not.toBeNull();
      expect(pinned.edge('e2')).not.toBeNull();
      expect(pinned.node('d')).toBeNull();
    } finally {
      pinned.teardown();
    }
  });
});

describe('钉住集只为正确性（a11y / 编辑 / 手势）', () => {
  it('aria-activedescendant 锚点节点：选中圈外节点后目标 DOM 恒在', () => {
    const m = mountCulled({ cull: true });
    try {
      selectByPointer(m.canvas, 3080, 3034); // c 中心（图坐标=屏幕坐标）
      flushSync();
      expect([...m.controller.getSelectionState().selected]).toEqual(['c']);
      const id = m.canvas.getAttribute('aria-activedescendant');
      expect(id).not.toBeNull();
      expect(m.target.querySelector(`[id="${id}"]`)).not.toBeNull();
      expect(m.node('c')).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('标题编辑目标：编辑中平移到远处，节点不消失且编辑器仍在', () => {
    const m = mountCulled({ cull: true });
    try {
      m.canvas.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 80, clientY: 24 }),
      );
      flushSync();
      expect(m.target.querySelector('[data-fl-title-editor]')).not.toBeNull();
      panTo(m.controller, 5000, 5000);
      expect(m.node('a')).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('连线手势起点节点：拖线中平移，起点节点不消失', () => {
    const m = mountCulled({ cull: true });
    try {
      m.controller.dispatchInput({ type: 'pointer-down', x: 170, y: 44, button: 0, modifiers: [] });
      m.controller.dispatchInput({ type: 'pointer-move', x: 400, y: 300, modifiers: [] });
      expect(m.controller.getLinkState().gesture.kind).toBe('drag');
      panTo(m.controller, 5000, 5000);
      expect(m.node('a')).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('reroute 手势边：拖中继点中平移，边路径不消失', () => {
    const base = baselineGraph();
    const graph: CanvasGraphState = {
      ...base,
      edges: base.edges.map((e) => (e.id === 'e1' ? { ...e, reroutes: [{ x: 250, y: 100 }] } : e)),
    };
    const m = mountCulled({ graph, cull: true });
    try {
      m.controller.dispatchInput({
        type: 'pointer-down',
        x: 250,
        y: 100,
        button: 0,
        modifiers: [],
      });
      m.controller.dispatchInput({ type: 'pointer-move', x: 260, y: 110, modifiers: [] });
      expect(m.controller.getRerouteState().gesture.kind).toBe('drag');
      panTo(m.controller, 5000, 5000);
      expect(m.edge('e1')).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('focus 集合不钉（07 §7 / 09 §4）：可见成员带 data-fl-focus，圈外成员不挂载，根旗标仍在', () => {
    const m = mountCulled({ cull: true, focus: { nodes: ['a', 'c'] } });
    try {
      expect(m.node('a')?.hasAttribute('data-fl-focus')).toBe(true);
      expect(m.node('c')).toBeNull();
      expect(m.canvas.hasAttribute('data-fl-focus-active')).toBe(true);
      expect(m.mountedNodeCount()).toBe(2); // a/b 可见；c/d 圈外
    } finally {
      m.teardown();
    }
  });
});

describe('动画接缝（剔除卸载/重进/图删除）', () => {
  it('cull 卸载零 outro；重进零 intro（配了退场时长也一样）', () => {
    const probe = installAnimateProbe();
    const m = mountCulled({ cull: true, animation: { node: { exitDuration: 500 } } });
    try {
      panTo(m.controller, 5000, 5000); // a/b 出圈、c/d 进圈
      expect(probe.calls).toHaveLength(0);
      panTo(m.controller, 0, 0);
      expect(probe.calls).toHaveLength(0);
    } finally {
      m.teardown();
      probe.restore();
    }
  });

  it('图删除且可见 → 恰一次 outro；删除已剔除节点 → 零 outro', () => {
    const probe = installAnimateProbe();
    const m = mountCulled({ cull: true, animation: { node: { exitDuration: 500 } } });
    try {
      void m.controller.applyExternal({ nodes: { remove: ['b'] } }, { animate: true });
      flushSync();
      expect(probe.calls).toHaveLength(1);
      panTo(m.controller, 3000, 3000); // b 早已卸载；c/d 进入视口
      void m.controller.applyExternal({ nodes: { remove: ['d'] } }, { animate: true });
      flushSync();
      expect(probe.calls).toHaveLength(2); // d 可见 → +1
      void m.controller.applyExternal({ nodes: { remove: ['a'] } }, { animate: true });
      flushSync();
      expect(probe.calls).toHaveLength(2); // a 已剔除 → +0
    } finally {
      m.teardown();
      probe.restore();
    }
  });

  it('run 的节点/边 pin：本批新增的离屏节点与边在 run 期间照常挂载', () => {
    const probe = installAnimateProbe();
    const m = mountCulled({
      cull: true,
      animation: {
        entryDelay: 0,
        node: { duration: 60 },
        edge: { duration: 0 },
        camera: { enabled: false },
      },
    });
    try {
      void m.controller.applyExternal(
        {
          nodes: {
            upsert: [
              { id: 'far-a', typeId: 'step', x: 6000, y: 6000 },
              { id: 'far-b', typeId: 'step', x: 6200, y: 6000 },
            ],
          },
          edges: {
            upsert: [
              {
                id: 'far-e',
                from: { nodeId: 'far-a', portId: 'out' },
                to: { nodeId: 'far-b', portId: 'in' },
              },
            ],
          },
        },
        { animate: true },
      );
      flushSync();
      const driver = m.controller.animationDriver as
        { runOf(channel: 'graph'): unknown } | undefined;
      expect(driver?.runOf('graph')).toBeDefined();
      expect(m.node('far-a')).not.toBeNull();
      expect(m.edge('far-e')).not.toBeNull();
    } finally {
      m.teardown();
      probe.restore();
    }
  });

  it('run settle 即释放 pin（无平移/缩放）：离屏新增节点随 run 结束卸载、挂载数回落', async () => {
    const probe = installAnimateProbe();
    const m = mountCulled({
      cull: true,
      animation: {
        entryDelay: 0,
        node: { duration: 60 },
        edge: { duration: 0 },
        camera: { enabled: false },
      },
    });
    try {
      const baseline = m.mountedNodeCount();
      void m.controller.applyExternal(
        {
          nodes: {
            upsert: [
              { id: 'far-a', typeId: 'step', x: 6000, y: 6000 },
              { id: 'far-b', typeId: 'step', x: 6200, y: 6000 },
            ],
          },
        },
        { animate: true },
      );
      flushSync();
      const driver = m.controller.animationDriver as
        { runOf(channel: 'graph'): unknown } | undefined;
      expect(driver?.runOf('graph')).toBeDefined();
      expect(m.node('far-a')).not.toBeNull();
      expect(m.mountedNodeCount()).toBe(baseline + 2); // run 期间 pinned
      await waitFor(() => m.node('far-a') === null);
      expect(driver?.runOf('graph')).toBeUndefined();
      expect(m.mountedNodeCount()).toBe(baseline); // settle 当拍释放，无需手势
    } finally {
      m.teardown();
      probe.restore();
    }
  });

  it('首次挂载零 intro（历史态瞬现——cull 重挂同款）', () => {
    const probe = installAnimateProbe();
    const m = mountCulled({ cull: true, animation: {} });
    try {
      expect(probe.calls).toHaveLength(0);
    } finally {
      m.teardown();
      probe.restore();
    }
  });
});

describe('cull 路径零 DOM 测量与纯函数预算（09 §7.5）', () => {
  it('剔除链路源文件零 getBoundingClientRect/IntersectionObserver', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const files = [
      'kernel/cull.ts',
      'svelte/cull.svelte.ts',
      'svelte/link-render.ts',
      'svelte/link-path.ts',
    ];
    for (const file of files) {
      const code = stripComments(readFileSync(join(root, file), 'utf8'));
      expect(code, file).not.toMatch(/getBoundingClientRect|IntersectionObserver/);
    }
  });

  it('5000 节点纯筛选 p95 ≤ 2ms（nodeSize 单源，无 DOM）', () => {
    const graph = gridGraph(5000);
    const rect = visibleGraphRect({ scale: 1, offsetX: 0, offsetY: 0 }, CULL_SIZE, 200)!;
    const source = { registry: stepRegistry() };
    for (let i = 0; i < 3; i++) visibleNodes(source, graph.nodes, rect); // 预热
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      visibleNodes(source, graph.nodes, rect);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    expect(times[Math.ceil(times.length * 0.95) - 1]).toBeLessThanOrEqual(2);
  });
});

/** 去掉块/行注释（静态扫描只认代码面——注释里的 API 名不算调用）。 */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}
