// @vitest-environment jsdom
// CanvasView 抬升查看挂载缝（票 22，21 §1/§2/§5/§8/§9B）：lift 关档零 DOM、只读
// 内建触发（双击/Enter）、宿主钩子优先、default 档与可编辑不劫持、卡片钩/几何/
// dialog 三角/内容组件 props、收起矩阵（Esc/背板/选中变化/数据与镜头不关/删除与
// 切容器瞬时关）、焦点进入/循环/归还与键盘隔离、DOM id 唯一。
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import {
  LIFT_VIEW_SIZE,
  clickAt,
  dblClickAt,
  fireKeyOn,
  liftGraph,
  liftRegistry,
  mountLiftView,
} from '../../fixtures/lift-view';
import LiftContentProbe, { liftProbe } from '../../fixtures/LiftContentProbe.svelte';
import LiftHarness from '../../fixtures/LiftHarness.svelte';
import { createLiftConfig } from '../../fixtures/lift-config.svelte';
import { createCanvasController } from './controller';

const NONE = { mode: 'none' } as const;
const A = { x: 160, y: 102 };
const B = { x: 160, y: 402 };
const C = { x: 480, y: 24 };

function openA(m: ReturnType<typeof mountLiftView>): void {
  clickAt(m.target, A.x, A.y);
  dblClickAt(m.target, A.x, A.y);
}

afterEach(() => {
  liftProbe.reset();
});

describe('lift 关档（DOM 与今天逐字相同）', () => {
  it('无 data-fl-lift*；双击/Enter 不开卡；lift(id) 状态开但无 DOM', () => {
    const m = mountLiftView({ readOnly: true, animation: NONE });
    try {
      expect(m.target.querySelectorAll('[data-fl-lift],[data-fl-lift-backdrop]')).toHaveLength(0);
      expect(m.canvas.hasAttribute('data-fl-lift-active')).toBe(false);
      openA(m);
      expect(m.card()).toBeNull();
      clickAt(m.target, A.x, A.y);
      fireKeyOn(m.canvas, { key: 'Enter' });
      expect(m.card()).toBeNull();
      void m.controller.lift('a');
      flushSync();
      expect(m.controller.getLiftedId()).toBe('a'); // 侧车状态在
      expect(m.card()).toBeNull(); // 视图面 inert
      m.controller.closeLift();
    } finally {
      m.teardown();
    }
  });
});

describe('内建触发（只读 + lift + content 档）', () => {
  it('双击开卡：属性钩/背板/dialog 三角/几何/内容 props/标题与类别/无节点行块', () => {
    liftProbe.reset();
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      clickAt(m.target, A.x, A.y);
      dblClickAt(m.target, A.x, A.y);
      const card = m.card()!;
      expect(card).not.toBeNull();
      expect(card.getAttribute('data-fl-lift-node')).toBe('a');
      expect(card.getAttribute('data-fl-lift-type')).toBe('shot');
      expect(card.hasAttribute('data-fl-satellite')).toBe(true);
      expect(m.backdrop()?.getAttribute('data-fl-lift-backdrop')).not.toBeNull();
      expect(m.backdrop()?.getAttribute('aria-hidden')).toBe('true');
      expect(m.canvas.getAttribute('data-fl-lift-active')).toBe('true');
      // dialog 三角与 id 关系
      expect(card.getAttribute('role')).toBe('dialog');
      expect(card.getAttribute('aria-modal')).toBe('true');
      const titleId = card.getAttribute('aria-labelledby')!;
      expect(card.id).toMatch(/-card$/); // 独立随机前缀（票 22 复核）
      expect(titleId).toMatch(/-title$/);
      expect(card.querySelector(`#${titleId}`)?.textContent).toBe('甲');
      expect(card.querySelector('.fl-lift-type')?.textContent).toBe('截图');
      expect(card.querySelector('.fl-lift-type')?.getAttribute('aria-hidden')).toBe('true');
      expect(card.style.getPropertyValue('--fl-node-cat')).toBe('#0ea5e9');
      // 几何 16:9 钉子（560×347 / 内容 560×315）
      expect(card.style.width).toBe('560px');
      expect(card.style.height).toBe('347px');
      const probe = m.probe(card)!;
      expect(probe.getAttribute('data-fl-probe-width')).toBe('560');
      expect(probe.getAttribute('data-fl-probe-height')).toBe('315');
      expect(probe.getAttribute('data-fl-probe-lod')).toBe('full');
      expect(probe.getAttribute('data-fl-probe-readonly')).toBe('true');
      expect(probe.getAttribute('data-fl-probe-selected')).toBe('true');
      expect(probe.getAttribute('data-fl-probe-type')).toBe('shot');
      expect(probe.getAttribute('data-fl-probe-data')).toBe(JSON.stringify({ 'fl:title': '甲' }));
      // 细节卡不含端口行/widget/chevron/徽章/进度条
      expect(
        card.querySelector(
          '[data-fl-port-label],[data-fl-widget],[data-fl-collapse],' +
            '[data-fl-node-badge],[data-fl-node-progress]',
        ),
      ).toBeNull();
      expect(m.controller.getLiftedId()).toBe('a');
    } finally {
      m.teardown();
    }
  });

  it('宿主 onNodeDoubleClick 返回 true → 不开卡；false/缺省 → 开卡', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      clickAt(m.target, A.x, A.y);
      m.controller.onNodeDoubleClick = () => true;
      dblClickAt(m.target, A.x, A.y);
      expect(m.card()).toBeNull();
      m.controller.onNodeDoubleClick = () => false;
      dblClickAt(m.target, A.x, A.y);
      expect(m.card()).not.toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('default 档不劫持（只读无动作、可编辑改名）；可编辑画布双击不抬升', () => {
    const readOnly = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      clickAt(readOnly.target, C.x, C.y);
      dblClickAt(readOnly.target, C.x, C.y);
      expect(readOnly.card()).toBeNull();
    } finally {
      readOnly.teardown();
    }
    const editable = mountLiftView({ lift: true, animation: NONE });
    try {
      clickAt(editable.target, C.x, C.y);
      dblClickAt(editable.target, C.x, C.y);
      expect(editable.target.querySelector('[data-fl-title-editor]')).not.toBeNull();
      expect(editable.card()).toBeNull();
      clickAt(editable.target, A.x, A.y);
      dblClickAt(editable.target, A.x, A.y);
      expect(editable.card()).toBeNull(); // content 档可编辑=无内建抬升
      void editable.controller.lift('a'); // 程序化路照开
      flushSync();
      expect(editable.card()).not.toBeNull();
      expect(editable.probe(editable.card())?.getAttribute('data-fl-probe-readonly')).toBe('false');
    } finally {
      editable.teardown();
    }
  });

  it('Enter（fl:activate-selection）：选中 content 档开卡；空选区不开', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      fireKeyOn(m.canvas, { key: 'Enter' });
      expect(m.card()).toBeNull();
      clickAt(m.target, A.x, A.y);
      fireKeyOn(m.canvas, { key: 'Enter' });
      expect(m.card()?.getAttribute('data-fl-lift-node')).toBe('a');
    } finally {
      m.teardown();
    }
  });

  it('单击 / Tab / 框选 / 多选 / 程序化选中都不开卡', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      clickAt(m.target, A.x, A.y);
      expect(m.card()).toBeNull();
      fireKeyOn(m.canvas, { key: 'Tab' });
      expect(m.card()).toBeNull();
      clickAt(m.target, A.x, A.y);
      clickAt(m.target, B.x, B.y, true);
      expect(m.card()).toBeNull();
      // 框选（空白起拖包住节点）
      m.canvas.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 900, clientY: 700 }),
      );
      m.canvas.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 0 }),
      );
      m.canvas.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 0, clientY: 0 }),
      );
      flushSync();
      expect(m.card()).toBeNull();
      expect(m.controller.getSelectionState().selected.has('a')).toBe(true);
    } finally {
      m.teardown();
    }
  });
});

describe('层位置 / 自定义上限框 / 未注册内容 / 子图导航', () => {
  it('卡片与背板住 .fl-canvas 内、.fl-world 外；双击触发不改选区', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      dblClickAt(m.target, A.x, A.y); // 无先点选：触发本身不改选区
      expect(m.card()).not.toBeNull();
      expect(m.controller.getSelectionState().selected.size).toBe(0);
      expect(m.card()!.parentElement).toBe(m.canvas);
      expect(m.card()!.closest('[data-fl-world]')).toBeNull();
      expect(m.backdrop()!.parentElement).toBe(m.canvas);
      expect(m.backdrop()!.closest('[data-fl-world]')).toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('自定义 maxSize 即时生效；未注册内容=空内容区但卡片照开', () => {
    const m = mountLiftView({
      lift: { maxSize: { width: 300, height: 300 } },
      readOnly: true,
      animation: NONE,
      nodeComponents: {},
    });
    try {
      clickAt(m.target, A.x, A.y);
      dblClickAt(m.target, A.x, A.y);
      const card = m.card()!;
      expect(card.style.width).toBe('300px');
      expect(card.style.height).toBe('200.75px');
      expect(m.probe(card)).toBeNull();
      expect(card.querySelector('[data-fl-lift-content]')?.childElementCount).toBe(0);
    } finally {
      m.teardown();
    }
  });

  it('lift:false 与不传同（无卡、无 data-fl-lift*）', () => {
    const m = mountLiftView({ lift: false, readOnly: true, animation: NONE });
    try {
      openA(m);
      expect(m.card()).toBeNull();
      expect(m.target.querySelectorAll('[data-fl-lift]')).toHaveLength(0);
      expect(m.canvas.hasAttribute('data-fl-lift-active')).toBe(false);
    } finally {
      m.teardown();
    }
  });

  it('子图占位双击仍导航（不开卡）；程序化导航不触发抬升', () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: NONE });
    try {
      clickAt(m.target, A.x, A.y);
      expect(m.controller.convertSelectionToSubgraph()).toBe(true);
      flushSync();
      const placeholder = m.controller.getState().nodes.find((n) => n.typeId === 'fl:subgraph')!;
      expect(placeholder).toBeDefined();
      dblClickAt(m.target, 20, 20);
      expect(m.controller.getNavPath()).toHaveLength(1);
      expect(m.card()).toBeNull();
    } finally {
      m.teardown();
    }
  });
});

describe('LiftOptions 变更即时重算（animation.lift 只影响下一次）', () => {
  it('lift prop 从 true 换成对象：卡片几何立即按新上限框重算，不重播', () => {
    const controller = createCanvasController({
      registry: liftRegistry(),
      initialGraph: liftGraph(),
    });
    const config = createLiftConfig(true);
    const target = document.createElement('div');
    document.body.appendChild(target);
    const instance = mount(LiftHarness, {
      target,
      props: {
        controller,
        config,
        nodeComponents: { shot: LiftContentProbe },
        readOnly: true,
      },
    });
    try {
      flushSync();
      controller.viewSize.set(LIFT_VIEW_SIZE);
      flushSync();
      dblClickAt(target, A.x, A.y);
      expect(target.querySelector<HTMLElement>('[data-fl-lift]')?.style.width).toBe('560px');
      config.set({ maxSize: { width: 300, height: 300 } });
      flushSync();
      expect(target.querySelector<HTMLElement>('[data-fl-lift]')?.style.width).toBe('300px');
      expect(target.querySelector<HTMLElement>('[data-fl-lift]')?.style.height).toBe('200.75px');
    } finally {
      unmount(instance);
      target.remove();
    }
  });
});
