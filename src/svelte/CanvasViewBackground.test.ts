// @vitest-environment jsdom
// CanvasView 背景层 DOM 缝（票 02，spec §4.10）：缺省零背景元素（1.34.0 DOM
// 不变）、dots/grid/cross 三态切换、token 走 --fl-bg-*、gap/size 可配、平移缩放
// 随动（屏幕间距恒在 [gap,2×gap)）、pointer-events: none、层序在世界层首子、
// 不进图/undo/序列化/semanticHash、PNG/SVG 导出中性。真实浏览器读数归
// /tmp harness（动画宽度/相位 jsdom 不算布局）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { createNodeRegistry, semanticHash } from '../kernel/index';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller';
import type { BackgroundOptions, BackgroundVariant } from './background-props';
import { createBackgroundProps } from '../../fixtures/background-props.svelte';
import CanvasView from './CanvasView.svelte';

const SIZE = { width: 1280, height: 800 };

function registry() {
  return createNodeRegistry([
    {
      typeId: 'task',
      label: '任务',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
  ]);
}

function makeController(): CanvasController {
  return createCanvasController({
    registry: registry(),
    initialGraph: {
      nodes: [
        { id: 'a', typeId: 'task', x: 10, y: 10, data: {} },
        { id: 'b', typeId: 'task', x: 300, y: 10, data: {} },
      ],
      edges: [
        {
          id: 'e1',
          from: { nodeId: 'a', portId: 'out' },
          to: { nodeId: 'b', portId: 'in' },
        },
      ],
      groups: [],
      subgraphs: [],
    },
  });
}

interface Mounted {
  controller: CanvasController;
  props: ReturnType<typeof createBackgroundProps>;
  target: HTMLElement;
  canvas: HTMLElement;
  world: HTMLElement;
  bg(): HTMLElement | null;
  teardown(): void;
}

function mountView(controller: CanvasController, initial?: BackgroundOptions): Mounted {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = createBackgroundProps(controller, initial);
  const instance = mount(CanvasView, { target, props });
  flushSync();
  controller.viewSize.set(SIZE);
  flushSync();
  const canvas = target.querySelector('.fl-canvas') as HTMLElement;
  const world = target.querySelector('.fl-world') as HTMLElement;
  return {
    controller,
    props,
    target,
    canvas,
    world,
    bg: () => target.querySelector('[data-fl-background]'),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 内联 style 原文拆表（jsdom 的 cssstyle 不保证解析复杂 gradient——读原文更稳）。 */
function inlineStyle(el: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of (el.getAttribute('style') ?? '').split(';')) {
    const colon = decl.indexOf(':');
    if (colon > 0) out[decl.slice(0, colon).trim()] = decl.slice(colon + 1).trim();
  }
  return out;
}

function px(value: string | undefined): number {
  return Number.parseFloat((value ?? '').replace('px', ''));
}

/** `background-position` 两轴读数。 */
function positionOf(style: Record<string, string>): [number, number] {
  const [x, y] = (style['background-position'] ?? '0 0').split(' ');
  return [px(x), px(y)];
}

function expectBand(screenGap: number, gap: number): void {
  expect(screenGap).toBeGreaterThanOrEqual(gap - 1e-6);
  expect(screenGap).toBeLessThan(gap * 2);
}

const VARIANTS: BackgroundVariant[] = ['dots', 'grid', 'cross'];

describe('缺省关闭：1.34.0 DOM 不变（票 02）', () => {
  it('不传 background：world 层无背景元素；开启只多一个背景层', () => {
    const off = mountView(makeController());
    const on = mountView(makeController(), { variant: 'dots' });
    try {
      expect(off.bg()).toBeNull();
      expect(off.target.querySelectorAll('[data-fl-background]')).toHaveLength(0);
      const offCount = off.world.querySelectorAll('*').length;
      expect(on.world.querySelectorAll('*').length).toBe(offCount + 1);
      expect(on.bg()).not.toBeNull();
    } finally {
      off.teardown();
      on.teardown();
    }
  });
});

describe('三态与样式（票 02）', () => {
  it('dots/grid/cross 各自的 gradient 与 --fl-bg-* token', () => {
    for (const variant of VARIANTS) {
      const m = mountView(makeController(), { variant });
      try {
        const bg = m.bg()!;
        const style = inlineStyle(bg);
        const image = style['background-image'];
        expect(bg.getAttribute('data-fl-background')).toBe(variant);
        expect(image).toBeTruthy();
        if (variant === 'dots') {
          expect(image).toContain('radial-gradient');
          expect(image).toContain('--fl-bg-dot');
        } else if (variant === 'grid') {
          expect(image).toContain('linear-gradient');
          expect(image).not.toContain('radial-gradient');
          expect(image).toContain('--fl-bg-line');
        } else {
          expect(image!.match(/radial-gradient/g)).toHaveLength(2);
          expect(image).toContain('--fl-bg-cross');
        }
      } finally {
        m.teardown();
      }
    }
  });

  it('背景层贴 world 底、不吃指针：position absolute + pointer-events none', () => {
    const m = mountView(makeController(), { variant: 'dots' });
    try {
      const bg = m.bg()!;
      const style = inlineStyle(bg);
      expect(bg.parentElement).toBe(m.world);
      expect(m.world.querySelector('[data-fl-world]')).toBeNull(); // 自身就是 world
      expect(m.world.firstElementChild).toBe(bg);
      expect(style.position).toBe('absolute');
      expect(style['pointer-events']).toBe('none');
      expect(bg.hasAttribute('aria-hidden')).toBe(true);
    } finally {
      m.teardown();
    }
  });

  it('gap/size 可配：屏幕 px 直落 background-size 与渐变尺寸', () => {
    const grid = mountView(makeController(), { variant: 'grid', gap: 40, size: 3 });
    const dots = mountView(makeController(), { variant: 'dots' });
    try {
      expect(inlineStyle(grid.bg()!)['background-size']).toBe('40px 40px');
      expect(inlineStyle(grid.bg()!)['background-image']).toContain('3px');
      expect(inlineStyle(dots.bg()!)['background-size']).toBe('24px 24px');
      expect(inlineStyle(dots.bg()!)['background-image']).toContain('1px'); // 缺省直径 2 → 半径 1
    } finally {
      grid.teardown();
      dots.teardown();
    }
  });
});

describe('随视口平移缩放（票 02）', () => {
  it('平移更新相位、缩放更新反变换与 2 的幂格距；屏幕间距始终在 [gap,2gap)', () => {
    const m = mountView(makeController(), { variant: 'dots' });
    try {
      const bg = m.bg()!;
      expect(inlineStyle(bg).left).toBe('0px');
      expect(inlineStyle(bg)['background-size']).toBe('24px 24px');

      m.controller.setViewport({ scale: 2, offsetX: 100, offsetY: 50 });
      flushSync();
      let style = inlineStyle(bg);
      expect(style.left).toBe('100px');
      expect(style.top).toBe('50px');
      expect(style.width).toBe('100%');
      expect(style.height).toBe('100%');
      expect(style['transform-origin']).toBe('0 0');
      expect(style.transform).toBe('scale(0.5)');
      expect(style['background-size']).toBe('24px 24px');
      expect(positionOf(style)[0]).toBeCloseTo(16, 6); // -200 mod 24
      expect(positionOf(style)[1]).toBeCloseTo(20, 6); // -100 mod 24
      expectBand(px(style['background-size']), 24);

      m.controller.setViewport({ scale: 0.4, offsetX: 37, offsetY: 5 });
      flushSync();
      style = inlineStyle(bg);
      expect(style.left).toBe('37px');
      expect(style.transform).toBe('scale(2.5)');
      expect(px(style['background-size'])).toBeCloseTo(38.4, 6); // 世界 96 × 0.4
      expect(positionOf(style)[0]).toBeCloseTo(23.6, 6); // -14.8 mod 38.4
      expect(positionOf(style)[1]).toBeCloseTo(36.4, 6);
      expectBand(px(style['background-size']), 24);
      expect(m.world.getAttribute('style')).toContain('scale(0.4)');
    } finally {
      m.teardown();
    }
  });

  it('prop 反应式切换三态/关闭：同一画布不重挂即换层', () => {
    const m = mountView(makeController(), { variant: 'dots' });
    try {
      m.props.background = { variant: 'cross' };
      flushSync();
      expect(m.bg()!.getAttribute('data-fl-background')).toBe('cross');
      m.props.background = { variant: 'grid', gap: 32 };
      flushSync();
      expect(m.bg()!.getAttribute('data-fl-background')).toBe('grid');
      expect(inlineStyle(m.bg()!)['background-size']).toBe('32px 32px');
      m.props.background = undefined;
      flushSync();
      expect(m.bg()).toBeNull();
    } finally {
      m.teardown();
    }
  });
});

describe('副作用隔离（票 02）：不进图/undo/序列化/semanticHash/导出', () => {
  it('开关背景不改变 UI 格式、semanticHash、SVG 导出与历史', () => {
    const controller = makeController();
    const off = mountView(controller);
    const offUi = JSON.stringify(off.controller.toUiFormat());
    const offHash = semanticHash(off.controller.toUiFormat());
    const offSvg = off.controller.exportSVG();
    const offState = JSON.stringify(off.controller.getState());
    off.teardown();

    const on = mountView(controller, { variant: 'cross', gap: 40, size: 2 });
    try {
      expect(on.controller.canUndo()).toBe(false);
      expect(JSON.stringify(on.controller.toUiFormat())).toBe(offUi);
      expect(semanticHash(on.controller.toUiFormat())).toBe(offHash);
      expect(on.controller.exportSVG()).toBe(offSvg);
      expect(JSON.stringify(on.controller.getState())).toBe(offState);
      expect(on.controller.getState().nodes).toHaveLength(2);
    } finally {
      on.teardown();
    }
  });
});
