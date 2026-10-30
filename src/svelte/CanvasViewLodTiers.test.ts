// @vitest-environment jsdom
// CanvasView 缩放档换档缝（票 20，19 §4/§8C）：选中/标题编辑/宿主 fullIds 回
// 全量、取消回低配块；selectionFull:false 与抬升侧车豁免；中间档形状（内容组件
// 收 lod:'mid'、无行块/chevron）；0.2↔0.8 往返十次读数回基线、根不重挂、无新
// 动画 run；fullIds 不强制挂载。
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import { installAnimateProbe } from '../../fixtures/animation-view';
import { setScale, clickAt, mixedGraph, mountLodView } from '../../fixtures/lod-view';
import ContentFixture from '../../fixtures/ContentFixture.svelte';
import LodContentProbe, { contentProbe } from '../../fixtures/LodContentProbe.svelte';

const LOW = { scale: 0.2, offsetX: 0, offsetY: 0 };

function dblClickAt(canvas: HTMLElement, x: number, y: number): void {
  canvas.dispatchEvent(
    new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    }),
  );
  flushSync();
}

describe('覆盖规则（选中 / 标题编辑 / fullIds / selectionFull / 抬升豁免）', () => {
  it('选中低配节点 → 标题条+内容与 lod=full；取消选中回块', () => {
    const m = mountLodView({
      graph: mixedGraph(),
      lod: true,
      viewport: LOW,
      nodeComponents: { shot: ContentFixture },
    });
    try {
      expect(m.lodOf('a')).toBe('low');
      expect(m.node('a')?.childElementCount).toBe(0);
      clickAt(m.target, 5, 5);
      expect(m.lodOf('a')).toBe('full');
      expect(m.node('a')?.querySelector('[data-fl-node-header]')).not.toBeNull();
      expect(m.node('a')?.querySelector('[data-fl-content-fixture="a"]')).not.toBeNull();
      expect(
        m.target
          .querySelector('[data-fl-content-fixture="a"]')
          ?.getAttribute('data-fl-content-lod'),
      ).toBe('full');
      clickAt(m.target, 200, 200);
      expect(m.lodOf('a')).toBe('low');
      expect(m.node('a')?.childElementCount).toBe(0);
      expect(m.target.querySelector('[data-fl-content-fixture]')).toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('标题编辑目标回全量（原位编辑器锚在标题条）', () => {
    const m = mountLodView({ graph: mixedGraph(), lod: true, viewport: LOW });
    try {
      expect(m.node('b')?.childElementCount).toBe(0);
      dblClickAt(m.canvas, 90, 4); // b 在屏幕 x 80..128（content 型不参与原位改名）
      expect(m.target.querySelector('[data-fl-title-editor]')).not.toBeNull();
      expect(m.lodOf('b')).toBe('full');
      expect(m.node('b')?.querySelector('[data-fl-node-header]')).not.toBeNull();
      expect(m.lodOf('a')).toBe('low');
    } finally {
      m.teardown();
    }
  });

  it('宿主 fullIds 回全量；只影响保真度（挂载数不变）', () => {
    const m = mountLodView({
      graph: mixedGraph(),
      lod: { fullIds: ['a'] },
      viewport: LOW,
    });
    try {
      expect(m.lodOf('a')).toBe('full');
      expect(m.lodOf('b')).toBe('low');
      expect(m.node('a')?.querySelector('[data-fl-node-header]')).not.toBeNull();
      expect(m.canvas.getAttribute('data-fl-mounted-node-count')).toBe('2');
      // 边侧 data-fl-lod=基准档（不受逐节点覆盖影响）；端口点只给回全量节点
      expect(m.edgesSvg()?.getAttribute('data-fl-lod')).toBe('low');
      const dots = [...m.target.querySelectorAll('.fl-port')];
      expect(dots.length).toBeGreaterThan(0);
      expect(dots.every((dot) => dot.getAttribute('data-fl-node') === 'a')).toBe(true);
    } finally {
      m.teardown();
    }
  });

  it('fullIds 不强制挂载：剔除仍决定成员（圈外点名节点不出现）', () => {
    const base = mixedGraph();
    const graph = {
      ...base,
      nodes: [...base.nodes, { id: 'c', typeId: 'step', x: 5000, y: 5000, data: {} }],
    };
    const m = mountLodView({
      graph,
      lod: { fullIds: ['c'] },
      cull: true,
      viewport: { scale: 1, offsetX: 0, offsetY: 0 },
    });
    try {
      expect(m.node('c')).toBeNull();
      expect(m.canvas.getAttribute('data-fl-mounted-node-count')).toBe('2');
    } finally {
      m.teardown();
    }
  });

  it('selectionFull:false：选中只留选中视觉，块保持低配', () => {
    const m = mountLodView({
      graph: mixedGraph(),
      lod: { selectionFull: false },
      viewport: LOW,
      nodeComponents: { shot: ContentFixture },
    });
    try {
      clickAt(m.target, 5, 5);
      const root = m.node('a');
      expect(root?.classList.contains('fl-selected')).toBe(true);
      expect(m.lodOf('a')).toBe('low');
      expect(root?.childElementCount).toBe(0);
      expect(m.target.querySelector('[data-fl-content-fixture]')).toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('抬升节点豁免选中回全量（22 侧车缝：getLiftedId 存在时读取）', () => {
    const m = mountLodView({ graph: mixedGraph(), lod: true, viewport: LOW });
    try {
      const host = m.controller as typeof m.controller & { getLiftedId?: () => string | undefined };
      clickAt(m.target, 5, 5);
      expect(m.lodOf('a')).toBe('full'); // 无侧车：选中回全量（19 基线）
      // 侧车出现经 controller 通知刷新（无需改选区/缩放）
      host.getLiftedId = () => 'a';
      m.controller.setNodeData('b', { caption: 'y' });
      flushSync();
      expect(m.lodOf('a')).toBe('low'); // 抬升豁免：底层保持低配
      expect(m.node('a')?.classList.contains('fl-selected')).toBe(true);
      expect(m.node('a')?.childElementCount).toBe(0);
      delete host.getLiftedId;
      clickAt(m.target, 200, 200);
      clickAt(m.target, 5, 5);
      expect(m.lodOf('a')).toBe('full');
    } finally {
      m.teardown();
    }
  });
});

describe('中间档形状（scale 0.5）', () => {
  it('内容型=标题条+内容（组件收 lod:mid）；默认型=标题条，无行块/chevron；进度保留', () => {
    const m = mountLodView({
      graph: mixedGraph(),
      lod: true,
      viewport: { scale: 0.5, offsetX: 0, offsetY: 0 },
      nodeComponents: { shot: ContentFixture },
      nodeStates: { a: { vars: { progress: 40 } } },
    });
    try {
      expect(m.lodOf('a')).toBe('mid');
      expect(m.lodOf('b')).toBe('mid');
      const a = m.node('a')!;
      expect(a.querySelector('[data-fl-node-header]')).not.toBeNull();
      expect(
        a.querySelector('[data-fl-content-fixture="a"]')?.getAttribute('data-fl-content-lod'),
      ).toBe('mid');
      expect(a.querySelector('[data-fl-node-progress]')).not.toBeNull();
      const b = m.node('b')!;
      expect(b.querySelector('[data-fl-node-header]')).not.toBeNull();
      expect(b.querySelector('[data-fl-node-badge]')).not.toBeNull();
      expect(b.querySelector('[data-fl-port-label]')).toBeNull();
      expect(b.querySelector('[data-fl-widget]')).toBeNull();
      expect(b.querySelector('[data-fl-collapse]')).toBeNull();
    } finally {
      m.teardown();
    }
  });
});

describe('换档往返无泄漏（0.2↔0.8 十次）', () => {
  it('读数回基线、根不重挂、内容组件挂/卸 1:1、DOM id 唯一、无新动画 run', () => {
    contentProbe.reset();
    const probe = installAnimateProbe();
    const m = mountLodView({
      graph: mixedGraph(),
      lod: true,
      viewport: LOW,
      nodeComponents: { shot: LodContentProbe },
    });
    try {
      const baselineElements = m.target.querySelectorAll('*').length;
      const root = m.node('a');
      expect(m.lodOf('a')).toBe('low');
      expect(contentProbe.mounts).toBe(0);
      probe.calls.length = 0;
      for (let i = 0; i < 10; i++) {
        setScale(m.controller, 0.8);
        expect(m.lodOf('a')).toBe('full');
        setScale(m.controller, 0.2);
        expect(m.lodOf('a')).toBe('low');
      }
      expect(m.node('a')).toBe(root); // keyed each：根不重挂
      expect(m.target.querySelectorAll('*').length).toBe(baselineElements);
      expect(contentProbe.mounts).toBe(10);
      expect(contentProbe.unmounts).toBe(10);
      expect(m.target.querySelector('[data-fl-lod-content]')).toBeNull();
      const ids = [...m.target.querySelectorAll('[id]')].map((el) => el.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(probe.calls).toHaveLength(0);
      const driver = m.controller.animationDriver as
        { runOf(channel: 'graph'): unknown } | undefined;
      expect(driver?.runOf('graph')).toBeUndefined();
    } finally {
      probe.restore();
      m.teardown();
    }
  }, 20000);
});

describe('开关与阈值（配置面）', () => {
  it('lod:false = 关（无 data-fl-lod）；两档/强制低配按阈值解析', () => {
    const off = mountLodView({ graph: mixedGraph(), lod: false, viewport: LOW });
    try {
      expect(off.target.querySelectorAll('[data-fl-lod]')).toHaveLength(0);
    } finally {
      off.teardown();
    }
    const two = mountLodView({
      graph: mixedGraph(),
      lod: { midBelowScale: false },
      viewport: { scale: 0.31, offsetX: 0, offsetY: 0 },
    });
    const forced = mountLodView({
      graph: mixedGraph(),
      lod: { lowBelowScale: 4 },
      viewport: { scale: 1, offsetX: 0, offsetY: 0 },
    });
    try {
      expect(two.lodOf('a')).toBe('full'); // 两档：0.31 > 0.3
      expect(forced.lodOf('a')).toBe('low'); // 阈值高于视口上限=常驻低配
    } finally {
      two.teardown();
      forced.teardown();
    }
  });
});
