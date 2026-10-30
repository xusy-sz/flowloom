// @vitest-environment jsdom
// 抬升与缩放档/剔除/退场/卸载的接缝（票 22，21 §4/§6/§9B）：低配底图保持档位、
// 抬升节点豁免选中回全量、selectionFull:false、fullIds/titleEdit 照旧；卡片不在
// 剔除面、挂载计数不含卡片、不 pin；开/关往返 1:1 无泄漏；退场窗口 DOM 保留；
// 视图卸载开场 run disposed、侧车保留。
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import {
  clickAt,
  contentNode,
  dblClickAt,
  liftGraph,
  mountLiftView,
} from '../../fixtures/lift-view';
import { liftProbe } from '../../fixtures/LiftContentProbe.svelte';

const NONE = { mode: 'none' } as const;
const LOW = { scale: 0.2, offsetX: 0, offsetY: 0 };
const A = { x: 160, y: 102 };
/** 低配镜头（scale 0.2）：a 屏幕 64×40.8、c 屏幕 32×9.6。 */
const LOW_A = { x: 20, y: 20 };
const LOW_C = { x: 96, y: 4 };

function openA(m: ReturnType<typeof mountLiftView>): void {
  clickAt(m.target, A.x, A.y);
  dblClickAt(m.target, A.x, A.y);
}

function openLowA(m: ReturnType<typeof mountLiftView>): void {
  clickAt(m.target, LOW_A.x, LOW_A.y);
  dblClickAt(m.target, LOW_A.x, LOW_A.y);
}

function lodOf(m: ReturnType<typeof mountLiftView>, id: string): string | null {
  return m.node(id)?.getAttribute('data-fl-lod') ?? null;
}

describe('缩放档接缝（低配底图 + 卡片全量）', () => {
  it('selectionFull:false：底层保持 low、卡片唯一内容实例；关后选中仍在仍 low', () => {
    liftProbe.reset();
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      lod: { selectionFull: false },
      viewport: LOW,
      animation: NONE,
    });
    try {
      expect(lodOf(m, 'a')).toBe('low');
      openLowA(m);
      expect(m.node('a')?.classList.contains('fl-selected')).toBe(true);
      expect(lodOf(m, 'a')).toBe('low');
      expect(m.node('a')?.childElementCount).toBe(0);
      expect(m.target.querySelectorAll('[data-fl-lift-probe]')).toHaveLength(1);
      expect(m.probe(m.card())?.getAttribute('data-fl-probe-lod')).toBe('full');
      m.controller.closeLift();
      flushSync();
      expect(m.controller.getSelectionState().selected.has('a')).toBe(true);
      expect(lodOf(m, 'a')).toBe('low');
      expect(m.node('a')?.childElementCount).toBe(0);
    } finally {
      m.teardown();
    }
  });

  it('selectionFull 缺省：抬升节点豁免选中回全量；关后选中→回 full', () => {
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      lod: true,
      viewport: LOW,
      animation: NONE,
    });
    try {
      clickAt(m.target, LOW_A.x, LOW_A.y); // 选中基线（selectionFull 缺省会回全量）
      expect(lodOf(m, 'a')).toBe('full');
      dblClickAt(m.target, LOW_A.x, LOW_A.y); // 开卡 → 豁免
      expect(m.card()).not.toBeNull();
      expect(lodOf(m, 'a')).toBe('low');
      m.controller.closeLift();
      flushSync();
      expect(lodOf(m, 'a')).toBe('full'); // 选中仍在 → 回全量（19 基线）
    } finally {
      m.teardown();
    }
  });

  it('fullIds 照旧回全量（不在豁免面）；titleEdit 目标照旧 full', () => {
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      lod: { fullIds: ['a'] },
      viewport: LOW,
      animation: NONE,
    });
    try {
      void m.controller.lift('a');
      flushSync();
      expect(lodOf(m, 'a')).toBe('full');
      // 基座 + 卡片两份内容（中间/全量档的已知代价）
      expect(m.target.querySelectorAll('[data-fl-lift-probe]')).toHaveLength(2);
    } finally {
      m.teardown();
    }
    const editable = mountLiftView({ lift: true, lod: true, viewport: LOW, animation: NONE });
    try {
      clickAt(editable.target, LOW_C.x, LOW_C.y);
      dblClickAt(editable.target, LOW_C.x, LOW_C.y);
      expect(editable.target.querySelector('[data-fl-title-editor]')).not.toBeNull();
      expect(lodOf(editable, 'c')).toBe('full');
      void editable.controller.lift('a');
      flushSync();
      expect(editable.card()).not.toBeNull();
      expect(lodOf(editable, 'c')).toBe('full');
    } finally {
      editable.teardown();
    }
  });
});

describe('剔除接缝（卡片不在剔除面、不 pin、不计挂载数）', () => {
  it('被剔除的基座不影响卡片；挂载计数不含卡片；程序化镜头变化不关', () => {
    const graph = {
      ...liftGraph(),
      nodes: [...liftGraph().nodes, contentNode('z', 5000, 5000)],
    };
    const m = mountLiftView({
      graph,
      lift: true,
      readOnly: true,
      cull: true,
      animation: NONE,
    });
    try {
      const baseline = m.canvas.getAttribute('data-fl-mounted-node-count');
      expect(m.node('z')).toBeNull();
      void m.controller.lift('z'); // 圈外节点（读图模型）
      flushSync();
      expect(m.card()?.getAttribute('data-fl-lift-node')).toBe('z');
      expect(m.probe(m.card())?.getAttribute('data-fl-lift-probe')).toBe('z');
      expect(m.canvas.getAttribute('data-fl-mounted-node-count')).toBe(baseline); // 不 pin
      // 镜头移走：a 被剔除但卡片仍在（程序化视口变化不关）
      m.controller.setViewport({ scale: 1, offsetX: 10000, offsetY: 10000 });
      flushSync();
      expect(m.node('a')).toBeNull();
      expect(m.card()?.getAttribute('data-fl-lift-node')).toBe('z');
    } finally {
      m.teardown();
    }
  });
});

describe('往返无泄漏与退场/卸载', () => {
  it('开/关 10 次：内容挂/卸 1:1、DOM id 唯一、无残留、无 lift run', () => {
    liftProbe.reset();
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      lod: { selectionFull: false },
      viewport: LOW,
      animation: NONE,
    });
    try {
      for (let i = 0; i < 10; i++) {
        m.controller.lift('a');
        flushSync();
        expect(m.card()).not.toBeNull();
        m.controller.closeLift();
        flushSync();
        expect(m.card()).toBeNull();
      }
      expect(liftProbe.mounts).toBe(10);
      expect(liftProbe.unmounts).toBe(10);
      expect(m.target.querySelector('[data-fl-lift-probe]')).toBeNull();
      const ids = [...m.target.querySelectorAll('[id]')].map((el) => el.id);
      expect(new Set(ids).size).toBe(ids.length);
      const driver = m.controller.animationDriver as
        { runOf(channel: 'lift'): unknown } | undefined;
      expect(driver?.runOf('lift')).toBeUndefined();
    } finally {
      m.teardown();
    }
  });

  it('退场窗口：关闭开始后 getLiftedId 立即 undefined、DOM 保留、active 仍在；160ms 后卸载', async () => {
    const m = mountLiftView({ lift: true, readOnly: true }); // 退场缺省 160
    try {
      openA(m);
      m.controller.closeLift();
      flushSync();
      expect(m.controller.getLiftedId()).toBeUndefined();
      expect(m.card()).not.toBeNull();
      expect(m.backdrop()).not.toBeNull();
      expect(m.canvas.getAttribute('data-fl-lift-active')).toBe('true');
      await new Promise((resolve) => setTimeout(resolve, 200));
      flushSync();
      expect(m.card()).toBeNull();
      expect(m.canvas.hasAttribute('data-fl-lift-active')).toBe(false);
    } finally {
      m.teardown();
    }
  });

  it('视图卸载：开场 run disposed、控制器侧车保留', async () => {
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      animation: { lift: { duration: 5000 } },
    });
    const done = m.controller.lift('a');
    expect(m.controller.getLiftedId()).toBe('a');
    m.teardown();
    await expect(done).resolves.toEqual({ completed: false, reason: 'disposed' });
    expect(m.controller.getLiftedId()).toBe('a');
  });
});
