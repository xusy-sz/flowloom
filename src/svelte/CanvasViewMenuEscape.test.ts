// @vitest-environment jsdom
// 复核 B 回归：右键菜单开面期的 Esc 归属——plain Esc 归关菜单（出口分层不抢）、
// Shift+Esc 的出口 runner no-op（焦点不从菜单下抽走）。触发条件是空选区（菜单开
// 于空白）：旧序里 plain Esc 分层先于派发环旁路，空选区会直接向前出口。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);

interface Mounted {
  controller: CanvasController;
  canvas: HTMLElement;
  menu: () => HTMLElement | null;
  teardown: () => void;
}

function hostButton(id: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.id = id;
  el.textContent = id;
  return el;
}

/** DOM 序：before → 画布 target → after（出口候选用）；节点 a 在 (400,0)，空白
 * 右击点 (900,500)——jsdom rect 全零即画布本地坐标。 */
function mountView(): Mounted {
  const target = document.createElement('div');
  document.body.append(hostButton('fl-menu-before'), target, hostButton('fl-menu-after'));
  const controller = createCanvasController({
    registry,
    initialGraph: addNode(createGraph(), { id: 'a', typeId: 'step', x: 400, y: 0, data: {} }),
  });
  const instance = mount(CanvasView, {
    target,
    props: { controller, contextMenuItems: [{ label: '动作' }] },
  });
  flushSync();
  return {
    controller,
    canvas: target.querySelector<HTMLElement>('.fl-canvas')!,
    menu: () => target.querySelector('[data-fl-context-menu]'),
    teardown: () => {
      unmount(instance);
      document.body.innerHTML = '';
    },
  };
}

/** 空白右键开面（真 DOM contextmenu——归一化后进派发环旁路）。 */
function openMenu(m: Mounted): void {
  m.canvas.focus();
  m.canvas.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: 900,
      clientY: 500,
    }),
  );
  flushSync();
  expect(m.controller.getSelectionState().selected.size).toBe(0); // 空选区=本回归前提
  expect(m.controller.getContextMenuState()).toBeDefined();
  expect(m.menu()).not.toBeNull();
}

function fireKey(el: HTMLElement, init: KeyboardEventInit): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  flushSync();
}

describe('右键菜单开面期 Esc（复核 B——空选区回归）', () => {
  it('plain Esc 只关菜单：焦点留画布根、不触发出口', () => {
    const m = mountView();
    try {
      openMenu(m);
      fireKey(m.canvas, { key: 'Escape' });
      expect(m.controller.getContextMenuState()).toBeUndefined(); // 旁路收口
      expect(m.menu()).toBeNull();
      expect(document.activeElement).toBe(m.canvas); // 出口分层未抢（不向前离开）
    } finally {
      m.teardown();
    }
  });

  it('Shift+Esc 出口命令 no-op：焦点留画布根、菜单按既有契约关闭', () => {
    const m = mountView();
    try {
      openMenu(m);
      // 命令面直调同样 no-op（runner 判据在命令执行体，不在键路）
      expect(m.controller.commands.executeCommand('fl:exit-canvas')).toBe(true);
      expect(document.activeElement).toBe(m.canvas);
      fireKey(m.canvas, { key: 'Escape', shiftKey: true });
      expect(document.activeElement).toBe(m.canvas); // 出口 runner 因菜单开面 no-op
      // 菜单仍按既有契约关闭（ContextMenu 文档级 Esc 监听——任意修饰均关）
      expect(m.controller.getContextMenuState()).toBeUndefined();
      expect(m.menu()).toBeNull();
    } finally {
      m.teardown();
    }
  });
});
