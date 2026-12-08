// @vitest-environment jsdom
// ZoomControl 缩放卫星挂载缝（票 04）：DOM 钩子/aria 词表/缺省与自定义预设/加减/
// 锁定切换（aria-pressed+禁用）/适配与锁定中只居中/onViewportChange 只随视口变化
// （图变化/锁定翻转不触发）；锁定态跨卸载保留（宿主显式解除）。
import { describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { CanvasGraphState, CanvasViewport } from '../kernel/index';
import { addNode, createGraph, screenToGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import type { ZoomControlLabels } from './zoom-control';
import ZoomControl from './ZoomControl.svelte';

const registry = createNodeRegistry();

function singleNodeGraph(): CanvasGraphState {
  return addNode(createGraph(), {
    id: 'a',
    typeId: 'step',
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    data: {},
  });
}

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  root: () => HTMLElement | null;
  button: (hook: string) => HTMLButtonElement | null;
  presets: () => HTMLButtonElement[];
  teardown: () => void;
}

interface MountOptions {
  presets?: readonly number[];
  labels?: ZoomControlLabels;
  onViewportChange?: (viewport: CanvasViewport) => void;
  graph?: CanvasGraphState;
  viewport?: CanvasViewport;
  viewSize?: { width: number; height: number };
}

function mountControl(options: MountOptions = {}): Mounted {
  const controller = createCanvasController({
    registry,
    initialGraph: options.graph ?? singleNodeGraph(),
    initialViewport: options.viewport ?? { scale: 1, offsetX: 0, offsetY: 0 },
  });
  if (options.viewSize !== undefined) controller.viewSize.set(options.viewSize);
  const props: {
    controller: CanvasController;
    presets?: readonly number[];
    labels?: ZoomControlLabels;
    onViewportChange?: (viewport: CanvasViewport) => void;
  } = { controller };
  if (options.presets !== undefined) props.presets = options.presets;
  if (options.labels !== undefined) props.labels = options.labels;
  if (options.onViewportChange !== undefined) props.onViewportChange = options.onViewportChange;
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(ZoomControl, { target, props });
  flushSync();
  return {
    controller,
    target,
    root: () => target.querySelector('[data-fl-zoom-control]'),
    button: (hook) => target.querySelector(`[data-fl-zoom-${hook}]`),
    presets: () => [...target.querySelectorAll<HTMLButtonElement>('[data-fl-zoom-preset]')],
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

describe('ZoomControl（票 04 缩放卫星）', () => {
  it('缺省结构：根组语义+隔离标记、35/50/100 预设、加减与锁定钩子/aria', () => {
    const m = mountControl();
    try {
      const root = m.root()!;
      expect(root.getAttribute('role')).toBe('group');
      expect(root.getAttribute('aria-label')).toBe('缩放控制');
      expect(root.hasAttribute('data-fl-satellite')).toBe(true);
      const presets = m.presets();
      expect(presets.map((b) => b.textContent?.trim())).toEqual(['35%', '50%', '100%']);
      expect(presets.map((b) => b.getAttribute('aria-label'))).toEqual([
        '缩放到 35%',
        '缩放到 50%',
        '缩放到 100%',
      ]);
      expect(m.button('fit')!.getAttribute('aria-label')).toBe('适配全图');
      expect(m.button('in')!.textContent?.trim()).toBe('+');
      expect(m.button('in')!.getAttribute('aria-label')).toBe('放大');
      expect(m.button('out')!.textContent?.trim()).toBe('-');
      expect(m.button('out')!.getAttribute('aria-label')).toBe('缩小');
      const lock = m.button('lock')!;
      expect(lock.getAttribute('aria-label')).toBe('锁定缩放');
      expect(lock.getAttribute('aria-pressed')).toBe('false');
    } finally {
      m.teardown();
    }
  });

  it('预设点击=setZoom 绝对倍率（绕视口中心）；当前档 data 钩子高亮', () => {
    const m = mountControl({
      viewport: { scale: 1, offsetX: 100, offsetY: 50 },
      viewSize: { width: 800, height: 600 },
    });
    try {
      const center = { x: 400, y: 300 };
      const before = screenToGraph(m.controller.getViewport(), center);
      m.presets()[1]!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBeCloseTo(0.5, 12);
      const after = screenToGraph(m.controller.getViewport(), center);
      expect(after.x).toBeCloseTo(before.x, 10);
      expect(after.y).toBeCloseTo(before.y, 10);
      expect(m.presets()[1]!.getAttribute('data-fl-zoom-active')).toBe('true');
      expect(m.presets()[0]!.getAttribute('data-fl-zoom-active')).toBeNull();
      m.presets()[2]!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBeCloseTo(1, 12);
    } finally {
      m.teardown();
    }
  });

  it('预设可配置（文案=百分比）；越界由 controller 夹取', () => {
    const m = mountControl({ presets: [0.25, 99] });
    try {
      const presets = m.presets();
      expect(presets.map((b) => b.textContent?.trim())).toEqual(['25%', '9900%']);
      presets[1]!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBe(4); // DEFAULT_VIEWPORT_LIMITS.maxScale
      presets[0]!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBeCloseTo(0.25, 12);
    } finally {
      m.teardown();
    }
  });

  it('+/- 按钮走 controller.zoomBy（与键盘命令同一方法）：×1.2 与反向回 1', () => {
    const m = mountControl();
    try {
      m.button('in')!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBeCloseTo(1.2, 12);
      m.button('out')!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBeCloseTo(1, 12);
      expect(m.controller.canUndo()).toBe(false); // 视口域不入 undo
    } finally {
      m.teardown();
    }
  });

  it('锁定切换：aria-pressed/文案翻转、缩放按钮禁用且无效；解锁恢复', () => {
    const m = mountControl({ viewport: { scale: 1, offsetX: 0, offsetY: 0 } });
    try {
      const lock = m.button('lock')!;
      lock.click();
      flushSync();
      expect(m.controller.isZoomLocked()).toBe(true);
      expect(lock.getAttribute('aria-pressed')).toBe('true');
      expect(lock.getAttribute('aria-label')).toBe('解除缩放锁定');
      expect(lock.textContent?.trim()).toBe('解锁');
      expect(m.root()!.getAttribute('data-fl-zoom-locked')).toBe('true');
      for (const button of [...m.presets(), m.button('in')!, m.button('out')!]) {
        expect(button.disabled).toBe(true);
      }
      expect(m.button('fit')!.disabled).toBe(false); // 适配=居中导航，锁定不拦
      m.presets()[1]!.click(); // disabled=无事件
      m.button('in')!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBe(1);
      lock.click();
      flushSync();
      expect(m.controller.isZoomLocked()).toBe(false);
      expect(lock.getAttribute('aria-pressed')).toBe('false');
      expect(m.button('in')!.disabled).toBe(false);
      m.button('in')!.click();
      flushSync();
      expect(m.controller.getViewport().scale).toBeCloseTo(1.2, 12);
    } finally {
      m.teardown();
    }
  });

  it('适配按钮：按 viewSize 槽 = controller.fitView；锁定中只居中不缩放', () => {
    const m = mountControl({ viewSize: { width: 200, height: 150 } });
    try {
      m.button('fit')!.click();
      flushSync();
      expect(m.controller.getViewport()).toEqual({ scale: 0.5, offsetX: -100, offsetY: -100 });
      m.controller.setZoomLocked(true);
      m.controller.setViewport({ scale: 2, offsetX: 0, offsetY: 0 });
      m.button('fit')!.click();
      flushSync();
      expect(m.controller.getViewport()).toEqual({ scale: 2, offsetX: 50, offsetY: 12.5 });
    } finally {
      m.teardown();
    }
  });

  it('aria 词表可覆写（含锁定两态与预设文案）', () => {
    const labels: ZoomControlLabels = {
      group: 'Zoom controls',
      fit: 'Fit view',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      lock: 'Lock zoom',
      unlock: 'Unlock zoom',
      preset: (percent) => `Zoom to ${percent}%`,
    };
    const m = mountControl({ labels });
    try {
      expect(m.root()!.getAttribute('aria-label')).toBe('Zoom controls');
      expect(m.button('fit')!.getAttribute('aria-label')).toBe('Fit view');
      expect(m.button('in')!.getAttribute('aria-label')).toBe('Zoom in');
      expect(m.button('out')!.getAttribute('aria-label')).toBe('Zoom out');
      expect(m.presets()[1]!.getAttribute('aria-label')).toBe('Zoom to 50%');
      expect(m.button('lock')!.getAttribute('aria-label')).toBe('Lock zoom');
      m.button('lock')!.click();
      flushSync();
      expect(m.button('lock')!.getAttribute('aria-label')).toBe('Unlock zoom');
    } finally {
      m.teardown();
    }
  });

  it('onViewportChange 只随视口变化触发：图变化/锁定翻转不触发；卸载后停发', () => {
    const onChange = vi.fn();
    const m = mountControl({ onViewportChange: onChange });
    try {
      expect(onChange).not.toHaveBeenCalled(); // 挂载不回放
      m.controller.setViewport({ scale: 2, offsetX: 10, offsetY: 20 });
      flushSync();
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(m.controller.getViewport());
      m.controller.addNode({ id: 'n', typeId: 'step', x: 500, y: 0, data: {} });
      m.controller.setZoomLocked(true);
      flushSync();
      expect(onChange).toHaveBeenCalledTimes(1); // 非视口变更不触发
      m.controller.setZoomLocked(false);
      m.controller.zoomBy(1.2);
      flushSync();
      expect(onChange).toHaveBeenCalledTimes(2);
      m.presets()[0]!.click();
      flushSync();
      expect(onChange).toHaveBeenCalledTimes(3);
      const instance = m.controller;
      m.teardown();
      instance.setViewport({ scale: 1, offsetX: 0, offsetY: 0 });
      expect(onChange).toHaveBeenCalledTimes(3); // 卸载后不再监听
    } finally {
      // teardown 已在上面执行；避免重复卸载
    }
  });

  it('锁定态跨组件卸载保留（旁挂真源在 controller，宿主显式解除）', () => {
    const m = mountControl();
    m.button('lock')!.click();
    flushSync();
    expect(m.controller.isZoomLocked()).toBe(true);
    m.teardown();
    expect(m.controller.isZoomLocked()).toBe(true);
    m.controller.setZoomLocked(false);
    expect(m.controller.isZoomLocked()).toBe(false);
  });
});
