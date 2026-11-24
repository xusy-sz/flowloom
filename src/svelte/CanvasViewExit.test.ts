// @vitest-environment jsdom
// CanvasView 出口命令挂载缝（票 03）：两个内建出口命令无头 no-op，挂载后由渲染层
// setRunner 覆写为真 DOM 焦点转移；有在途手势（选区框/拖、连线、reroute）时 no-op
// ——不产生半截手势；出口不修改选区。
import { describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  before: HTMLButtonElement;
  after: HTMLButtonElement;
  teardown: () => void;
}

function hostButton(id: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.id = id;
  el.textContent = id;
  return el;
}

/** DOM 序：before → 画布 target → after（出口向前/向后的真实文档候选）。 */
function mountView(): Mounted {
  const before = hostButton('fl-before');
  const target = document.createElement('div');
  const after = hostButton('fl-after');
  document.body.append(before, target, after);
  const controller = createCanvasController({
    registry,
    initialGraph: addNode(createGraph(), { id: 'a', typeId: 'step', x: 0, y: 0, data: {} }),
  });
  const instance = mount(CanvasView, { target, props: { controller } });
  flushSync();
  const canvas = target.querySelector<HTMLElement>('.fl-canvas')!;
  return {
    controller,
    target,
    canvas,
    before,
    after,
    teardown: () => {
      unmount(instance);
      document.body.innerHTML = '';
    },
  };
}

function firePointer(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

function fireKey(el: HTMLElement, init: KeyboardEventInit): boolean {
  return el.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
  );
}

/** 选中节点 a（默认 160×48 中心；jsdom rect 全零即本地坐标）。 */
function selectA(m: Mounted): void {
  firePointer(m.canvas, 'pointerdown', { button: 0, clientX: 80, clientY: 24 });
  m.canvas.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 80, clientY: 24 }));
  flushSync();
}

describe('出口命令 runner 覆写（票 03）', () => {
  it('挂载后 executeCommand 真焦点转移：向前一次到画布后、向后一次到画布前', () => {
    const m = mountView();
    try {
      m.canvas.focus();
      expect(m.controller.commands.executeCommand('fl:exit-canvas')).toBe(true);
      expect(document.activeElement).toBe(m.after);
      m.canvas.focus();
      expect(m.controller.commands.executeCommand('fl:exit-canvas-backward')).toBe(true);
      expect(document.activeElement).toBe(m.before);
    } finally {
      m.teardown();
    }
  });

  it('有在途手势（选区框）时出口 no-op：焦点不动、手势保留（不产生半截手势）', () => {
    const m = mountView();
    try {
      m.canvas.focus();
      firePointer(m.canvas, 'pointerdown', {
        button: 0,
        clientX: 400,
        clientY: 400,
        ctrlKey: true,
      });
      flushSync();
      expect(m.controller.getSelectionState().gesture.kind).toBe('box');
      expect(m.controller.commands.executeCommand('fl:exit-canvas')).toBe(true); // 命令在册执行
      expect(document.activeElement).toBe(m.canvas); // 执行体 no-op
      expect(m.controller.getSelectionState().gesture.kind).toBe('box'); // 手势未被出口终止
      expect(m.controller.commands.executeCommand('fl:exit-canvas-backward')).toBe(true);
      expect(document.activeElement).toBe(m.canvas);
      expect(m.controller.getSelectionState().gesture.kind).toBe('box');
    } finally {
      m.teardown();
    }
  });

  it('有选区时向后出口：焦点出画布、选区不清（出口是导航不是选择操作）', () => {
    const m = mountView();
    try {
      selectA(m);
      expect([...m.controller.getSelectionState().selected]).toEqual(['a']);
      m.canvas.focus();
      expect(m.controller.commands.executeCommand('fl:exit-canvas-backward')).toBe(true);
      expect(document.activeElement).toBe(m.before);
      expect([...m.controller.getSelectionState().selected]).toEqual(['a']);
    } finally {
      m.teardown();
    }
  });
});

/** 在空白处按下（不起 pointerup）=选区框手势在途。票 04 缺省 plain 拖=平移，
 * 框选手势显式按 Ctrl（默认 boxModifier）起。 */
function startBoxGesture(m: Mounted): void {
  firePointer(m.canvas, 'pointerdown', { button: 0, clientX: 400, clientY: 400, ctrlKey: true });
  flushSync();
}

const plainEsc = { key: 'Escape', ctrlKey: false, altKey: false, metaKey: false, shiftKey: false };

describe('plain Esc 三层（票 03——手势/选区/出口）', () => {
  it('无手势无选区：消费并向前出口一次，焦点离开画布、选区保持空', () => {
    const m = mountView();
    try {
      m.canvas.focus();
      expect(fireKey(m.canvas, plainEsc)).toBe(false); // 消费（preventDefault）
      expect(document.activeElement).toBe(m.after);
      expect([...m.controller.getSelectionState().selected]).toEqual([]);
    } finally {
      m.teardown();
    }
  });

  it('有选区：走既有清选区路（不出口、焦点留画布、选区清空）', () => {
    const m = mountView();
    try {
      selectA(m);
      m.canvas.focus();
      expect(fireKey(m.canvas, plainEsc)).toBe(false);
      expect(document.activeElement).toBe(m.canvas); // 未出口
      expect([...m.controller.getSelectionState().selected]).toEqual([]);
    } finally {
      m.teardown();
    }
  });

  it('有在途手势：走既有取消手势路（不出口、焦点留画布）', () => {
    const m = mountView();
    try {
      startBoxGesture(m);
      expect(m.controller.getSelectionState().gesture.kind).toBe('box');
      m.canvas.focus();
      expect(fireKey(m.canvas, plainEsc)).toBe(false);
      expect(document.activeElement).toBe(m.canvas); // 未出口
      expect(m.controller.getSelectionState().gesture.kind).toBe('idle'); // 手势取消
    } finally {
      m.teardown();
    }
  });

  it('repeat 只消费不执行：焦点留画布（随后非 repeat 才出口）', () => {
    const m = mountView();
    try {
      m.canvas.focus();
      expect(fireKey(m.canvas, { ...plainEsc, repeat: true })).toBe(false);
      expect(document.activeElement).toBe(m.canvas);
      expect(fireKey(m.canvas, plainEsc)).toBe(false);
      expect(document.activeElement).toBe(m.after);
    } finally {
      m.teardown();
    }
  });

  it('带修饰键的非 plain Esc 不走分层（Ctrl+Esc 不出口）', () => {
    const m = mountView();
    try {
      m.canvas.focus();
      expect(fireKey(m.canvas, { ...plainEsc, ctrlKey: true })).toBe(true); // 未绑=不消费
      expect(document.activeElement).toBe(m.canvas);
    } finally {
      m.teardown();
    }
  });
});

describe('宿主改绑接管（票 03）', () => {
  it('plain Esc 改绑自有命令：Esc 完全归宿主——自定义命令执行、不出口、不碰选区', () => {
    const m = mountView();
    try {
      const run = vi.fn();
      m.controller.commands.register({ id: 'host:esc', label: '宿主 Esc', run });
      m.controller.commands.unbind({ key: 'escape', ctrl: false, alt: false, shift: false });
      m.controller.commands.bind(
        { key: 'escape', ctrl: false, alt: false, shift: false },
        'host:esc',
      );
      selectA(m);
      m.canvas.focus();
      expect(fireKey(m.canvas, plainEsc)).toBe(false); // 命令表消费
      expect(run).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(m.canvas); // 未出口
      expect([...m.controller.getSelectionState().selected]).toEqual(['a']); // 未清选区
    } finally {
      m.teardown();
    }
  });

  it('plain Esc 改绑到结束命令：按宿主意图出口（分层不抢）', () => {
    const m = mountView();
    try {
      m.controller.commands.unbind({ key: 'escape', ctrl: false, alt: false, shift: false });
      m.controller.commands.bind(
        { key: 'escape', ctrl: false, alt: false, shift: false },
        'fl:exit-canvas',
      );
      m.canvas.focus();
      expect(fireKey(m.canvas, plainEsc)).toBe(false);
      expect(document.activeElement).toBe(m.after);
    } finally {
      m.teardown();
    }
  });

  it('plain Esc 未绑：仍走分层出口（spec「或该组合键未绑定」）', () => {
    const m = mountView();
    try {
      m.controller.commands.unbind({ key: 'escape', ctrl: false, alt: false, shift: false });
      m.canvas.focus();
      expect(fireKey(m.canvas, plainEsc)).toBe(false);
      expect(document.activeElement).toBe(m.after);
    } finally {
      m.teardown();
    }
  });
});

describe('Shift+Esc 向后出口（票 03——命令表路径）', () => {
  const shiftEsc = { ...plainEsc, shiftKey: true };

  it('无手势无选区：一次向后出口到画布前候选', () => {
    const m = mountView();
    try {
      m.canvas.focus();
      expect(fireKey(m.canvas, shiftEsc)).toBe(false);
      expect(document.activeElement).toBe(m.before);
    } finally {
      m.teardown();
    }
  });

  it('有选区：照常出口且不清选区', () => {
    const m = mountView();
    try {
      selectA(m);
      m.canvas.focus();
      expect(fireKey(m.canvas, shiftEsc)).toBe(false);
      expect(document.activeElement).toBe(m.before);
      expect([...m.controller.getSelectionState().selected]).toEqual(['a']);
    } finally {
      m.teardown();
    }
  });

  it('有在途手势：执行体 no-op（不抢 Esc 取消手势、焦点不动、手势保留）', () => {
    const m = mountView();
    try {
      startBoxGesture(m);
      m.canvas.focus();
      expect(fireKey(m.canvas, shiftEsc)).toBe(false); // 绑定命中消费
      expect(document.activeElement).toBe(m.canvas);
      expect(m.controller.getSelectionState().gesture.kind).toBe('box');
    } finally {
      m.teardown();
    }
  });

  it('repeat 只消费不执行：焦点留画布；非 repeat 才出口', () => {
    const m = mountView();
    try {
      m.canvas.focus();
      expect(fireKey(m.canvas, { ...shiftEsc, repeat: true })).toBe(false);
      expect(document.activeElement).toBe(m.canvas);
      expect(fireKey(m.canvas, shiftEsc)).toBe(false);
      expect(document.activeElement).toBe(m.before);
    } finally {
      m.teardown();
    }
  });
});
