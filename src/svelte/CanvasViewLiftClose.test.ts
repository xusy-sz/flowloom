// @vitest-environment jsdom
// 抬升卡收起契约与可达性（票 22，21 §5/§8/§9B）：Esc（保留选中/焦点归还/二次清选）、
// 背板 pointerdown/click/wheel 吞手势、选中变化关、数据与程序化镜头不关、节点删除/
// 切容器瞬时关、lift(id2) 瞬时换内容、resize 重居中、只读翻转、焦点进入/循环/键盘
// 隔离、DOM id 唯一。
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import {
  clickAt,
  contentNode,
  dblClickAt,
  fireKeyOn,
  fireWheelOn,
  liftGraph,
  mountLiftView,
} from '../../fixtures/lift-view';
import { liftProbe } from '../../fixtures/LiftContentProbe.svelte';

const NONE = { mode: 'none' } as const;
const A = { x: 160, y: 102 };

function openA(m: ReturnType<typeof mountLiftView>): void {
  clickAt(m.target, A.x, A.y);
  dblClickAt(m.target, A.x, A.y);
}

function selected(m: ReturnType<typeof mountLiftView>): Set<string> {
  return new Set(m.controller.getSelectionState().selected);
}

describe('收起契约（Esc / 背板 / 选中变化）', () => {
  it('Esc 关卡保留选中、焦点还画布根；第二次 Esc 清选区', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      expect(m.card()).not.toBeNull();
      fireKeyOn(m.card()!, { key: 'Escape' });
      expect(m.card()).toBeNull();
      expect(m.backdrop()).toBeNull();
      expect(m.canvas.hasAttribute('data-fl-lift-active')).toBe(false);
      expect(selected(m)).toEqual(new Set(['a']));
      expect(document.activeElement).toBe(m.canvas);
      fireKeyOn(m.canvas, { key: 'Escape' });
      expect(selected(m).size).toBe(0);
    } finally {
      m.teardown();
    }
  });

  it('背板 pointerdown/click 关且吞事件（选区不穿透）；wheel/拖拽不缩放不平移', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      m.backdrop()!.dispatchEvent(
        new MouseEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 900,
          clientY: 700,
        }),
      );
      flushSync();
      expect(m.card()).toBeNull();
      expect(selected(m)).toEqual(new Set(['a']));
      // click 路
      openA(m);
      m.backdrop()!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      flushSync();
      expect(m.card()).toBeNull();
      // wheel：关卡片且视口零变化
      openA(m);
      const before = { ...m.controller.getViewport() };
      fireWheelOn(m.backdrop()!);
      expect(m.card()).toBeNull();
      expect(m.controller.getViewport()).toEqual(before);
      // 拖拽背板：零平移
      openA(m);
      const dragBefore = { ...m.controller.getViewport() };
      m.backdrop()!.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 900, clientY: 700 }),
      );
      m.canvas.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 800, clientY: 600 }),
      );
      m.canvas.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 800, clientY: 600 }),
      );
      flushSync();
      expect(m.controller.getViewport()).toEqual(dragBefore);
    } finally {
      m.teardown();
    }
  });

  it('选中变化（Tab）关卡片；节点数据/程序化视口变化不关', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      m.controller.setNodeData('a', { caption: '新' });
      flushSync();
      expect(m.card()).not.toBeNull();
      expect(m.probe(m.card())?.getAttribute('data-fl-probe-data')).toContain('新');
      m.controller.setViewport({ scale: 2, offsetX: 10, offsetY: 10 });
      flushSync();
      expect(m.card()).not.toBeNull();
      void m.controller.animate({ to: { kind: 'point', x: 50, y: 50 } });
      flushSync();
      expect(m.card()).not.toBeNull();
      fireKeyOn(m.canvas, { key: 'Tab' });
      expect(m.card()).toBeNull();
    } finally {
      m.teardown();
    }
  });
});

describe('失效关闭（节点删除/切容器）与换内容', () => {
  it('节点删除：瞬时关（无退场窗口）、侧车清、焦点归还', () => {
    const m = mountLiftView({ lift: true, readOnly: true }); // 全动画档：退场缺省 160
    try {
      openA(m);
      m.card()!.focus();
      m.controller.removeNode('a');
      flushSync();
      expect(m.card()).toBeNull();
      expect(m.backdrop()).toBeNull();
      expect(m.controller.getLiftedId()).toBeUndefined();
      expect(m.canvas.hasAttribute('data-fl-lift-active')).toBe(false);
      expect(document.activeElement).toBe(m.canvas);
    } finally {
      m.teardown();
    }
  });

  it('切容器（转成子图）：瞬时关、侧车清', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      expect(m.controller.convertSelectionToSubgraph()).toBe(true);
      flushSync();
      expect(m.card()).toBeNull();
      expect(m.controller.getLiftedId()).toBeUndefined();
    } finally {
      m.teardown();
    }
  });

  it('lift(id2) 瞬时换内容：键控卸旧挂新、无 FLIP；重激活同节点 no-op', async () => {
    liftProbe.reset();
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      expect(m.probe(m.card())?.getAttribute('data-fl-lift-probe')).toBe('a');
      expect(liftProbe.mounts).toBe(3); // 基座两 content 节点（全量档）+ 卡片
      await expect(m.controller.lift('b')).resolves.toEqual({ completed: true, instant: true });
      flushSync();
      expect(m.card()?.getAttribute('data-fl-lift-node')).toBe('b');
      expect(m.probe(m.card())?.getAttribute('data-fl-lift-probe')).toBe('b');
      expect(liftProbe.unmounts).toBe(1);
      await expect(m.controller.lift('b')).resolves.toEqual({ completed: true, instant: true });
      expect(m.card()?.getAttribute('data-fl-lift-node')).toBe('b');
    } finally {
      m.teardown();
    }
  });

  it('视口尺寸变化：卡片重居中不关；节点尺寸变化重算几何/props', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      expect(m.card()?.style.width).toBe('560px');
      m.controller.viewSize.set({ width: 500, height: 500 });
      flushSync();
      expect(m.card()).not.toBeNull();
      expect(m.card()?.style.width).toBe('452px');
      expect(m.card()?.style.left).toBe('24px');
      m.controller.applyExternal({
        nodes: {
          upsert: [{ id: 'a', typeId: 'shot', x: 0, y: 0, width: 320, height: 360, data: {} }],
        },
      });
      flushSync();
      expect(m.card()).not.toBeNull();
      expect(m.probe(m.card())?.getAttribute('data-fl-probe-height')).toBe('388');
      expect(m.probe(m.card())?.getAttribute('data-fl-probe-width')).toBe('369.52381');
    } finally {
      m.teardown();
    }
  });

  it('只读翻转：卡片在、内容组件 readOnly 跟随、内建触发随姿态关闭', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      m.controller.setReadOnly(false);
      flushSync();
      expect(m.card()).not.toBeNull();
      expect(m.probe(m.card())?.getAttribute('data-fl-probe-readonly')).toBe('false');
      m.controller.closeLift();
      flushSync();
      clickAt(m.target, A.x, A.y);
      dblClickAt(m.target, A.x, A.y);
      expect(m.card()).toBeNull();
    } finally {
      m.teardown();
    }
  });
});

describe('可达性（对话框焦点与键盘隔离）', () => {
  it('打开聚焦首个可聚焦元素；Tab/Shift+Tab 卡内循环；Esc 归还画布根', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      const first = m.card()!.querySelector('[data-fl-probe-a]') as HTMLElement;
      const last = m.card()!.querySelector('[data-fl-probe-b]') as HTMLElement;
      expect(document.activeElement).toBe(first);
      fireKeyOn(first, { key: 'Tab' });
      expect(document.activeElement).toBe(last); // 中间步进
      fireKeyOn(last, { key: 'Tab' });
      expect(document.activeElement).toBe(first); // 末位→首位
      first.focus();
      fireKeyOn(first, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(last); // 首位→末位
      fireKeyOn(last, { key: 'Escape' });
      expect(document.activeElement).toBe(m.canvas);
    } finally {
      m.teardown();
    }
  });

  it('卡片内 Delete 不穿透（不删节点/不关卡）；DOM id 唯一且与节点 id 不同', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      openA(m);
      const active = document.activeElement as HTMLElement;
      fireKeyOn(active, { key: 'Delete' });
      expect(m.controller.getState().nodes).toHaveLength(3);
      expect(m.card()).not.toBeNull();
      const ids = [...m.target.querySelectorAll('[id]')].map((el) => el.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(m.card()!.id).not.toBe(m.node('a')!.id);
      expect(m.card()!.id).toMatch(/-card$/);
      expect(
        m.target.querySelector(`#${m.card()!.getAttribute('aria-labelledby')}`),
      ).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('节点 id 恰为 lift：卡片 id 走独立前缀不撞节点 id；aria-labelledby 解析到标题', () => {
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      animation: NONE,
      graph: {
        ...liftGraph(),
        nodes: [contentNode('lift', 0, 0), contentNode('b', 0, 300)],
      },
    });
    try {
      void m.controller.lift('lift');
      flushSync();
      const card = m.card()!;
      const node = m.node('lift')!;
      const titleId = card.getAttribute('aria-labelledby')!;
      expect(node.id.endsWith('-lift')).toBe(true); // 旧派生面：节点 id = `${idPrefix}-lift`
      expect(card.id).not.toBe(node.id);
      expect(card.id.startsWith('fl-lift-')).toBe(true);
      const nodePrefix = node.id.slice(0, -'-lift'.length);
      expect(card.id.startsWith(`${nodePrefix}-`)).toBe(false); // 文档 id 不派生自节点前缀
      const title = m.target.querySelector<HTMLElement>(`#${titleId}`);
      expect(title).not.toBeNull();
      expect(title?.textContent).toBe(card.querySelector('.fl-lift-title')?.textContent);
      const ids = [...m.target.querySelectorAll('[id]')].map((el) => el.id);
      expect(new Set(ids).size).toBe(ids.length);
    } finally {
      m.teardown();
    }
  });
});
