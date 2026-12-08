// @vitest-environment jsdom
// CanvasView 缩放锁定挂载缝（票 04）：真 DOM 事件路——滚轮/键盘 ± 锁定中不缩放、
// 平移照走；锁定真源住 controller，CanvasView 卸载不重置（宿主显式解除）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([
  { typeId: 'step', label: '步骤', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
]);

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  teardown: () => void;
}

function mountView(controller?: CanvasController): Mounted {
  const c =
    controller ??
    createCanvasController({
      registry,
      initialGraph: addNode(createGraph(), { id: 'a', typeId: 'step', x: 0, y: 0, data: {} }),
    });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller: c } });
  flushSync();
  return {
    controller: c,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

function fireWheel(canvas: HTMLElement, deltaY: number): boolean {
  return canvas.dispatchEvent(
    new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 80, clientY: 24, deltaY }),
  );
}

function fireKey(canvas: HTMLElement, key: string): void {
  canvas.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
}

function firePointer(canvas: HTMLElement, type: string, init: MouseEventInit): void {
  canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

describe('CanvasView 缩放锁定（票 04——真事件路）', () => {
  it('锁定拦截滚轮与键盘 ±；解锁恢复正常', () => {
    const m = mountView();
    try {
      expect(fireWheel(m.canvas, -200)).toBe(false); // 仍压页面滚动默认行为
      flushSync();
      expect(m.controller.getViewport().scale).toBeGreaterThan(1);
      m.controller.setZoomLocked(true);
      const locked = m.controller.getViewport();
      fireWheel(m.canvas, -200);
      fireKey(m.canvas, '=');
      flushSync();
      expect(m.controller.getViewport()).toBe(locked); // 滚轮/键盘均 no-op
      m.controller.setZoomLocked(false);
      fireKey(m.canvas, '=');
      flushSync();
      expect(m.controller.getViewport().scale).toBeGreaterThan(locked.scale);
    } finally {
      m.teardown();
    }
  });

  it('锁定保留平移：空格+拖拽照走（scale 不变）', () => {
    const m = mountView();
    try {
      m.controller.setZoomLocked(true);
      fireKey(m.canvas, ' ');
      firePointer(m.canvas, 'pointerdown', { button: 0, clientX: 10, clientY: 10 });
      firePointer(m.canvas, 'pointermove', { clientX: 40, clientY: 30 });
      firePointer(m.canvas, 'pointerup', { clientX: 40, clientY: 30 });
      flushSync();
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: -30, offsetY: -20 });
      expect(m.controller.isZoomLocked()).toBe(true);
    } finally {
      m.teardown();
    }
  });

  it('锁定态跨 CanvasView 卸载保留；重挂后滚轮仍被拦（宿主显式解除才恢复）', () => {
    const m = mountView();
    const controller = m.controller;
    controller.setZoomLocked(true);
    m.teardown();
    expect(controller.isZoomLocked()).toBe(true);
    const again = mountView(controller);
    try {
      const locked = controller.getViewport();
      fireWheel(again.canvas, -200);
      flushSync();
      expect(controller.getViewport()).toBe(locked);
      controller.setZoomLocked(false);
      fireWheel(again.canvas, -200);
      flushSync();
      expect(controller.getViewport().scale).toBeGreaterThan(1);
    } finally {
      again.teardown();
    }
  });
});
