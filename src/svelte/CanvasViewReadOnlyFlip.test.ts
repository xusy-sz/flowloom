// @vitest-environment jsdom
// CanvasView 只读姿态·翻转收场与 prop 绑定语义（票 14，吃票 08 定稿）：翻转关闭
// 搜索面板/改名框（不提交）/右键菜单、选区跨翻转存活、data-fl-read-only 随翻转
// 出入；保留面（tooltip/边高亮/aria/Tab/订阅/滚轮缩放）；CanvasView `readOnly`
// prop（undefined 不碰槽/true·false 绑定/卸载或回 undefined 复位 false）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller-types';
import type { ContextMenuItemsSource } from './context-menu';
import CanvasView from './CanvasView.svelte';
import { createReadOnlyProps } from '../../fixtures/ReadOnlyProps.svelte';
import {
  baseGraph,
  clickCanvas,
  dblClick,
  firePointer,
  flip,
  mountView,
  nodeBox,
  registry,
  rightClick,
} from '../../fixtures/readonly-canvas';

describe('只读姿态·翻转收场与保留面（票 14）', () => {
  it('翻转关闭搜索面板/改名框（不提交）/右键菜单；选区跨翻转存活；属性随翻转出入', () => {
    const contextMenuItems: ContextMenuItemsSource = [{ label: '宿主项' }];
    const f = mountView({ extra: { contextMenuItems } });
    try {
      clickCanvas(f, 90, 34); // 选 g
      dblClick(f, 900, 500);
      expect(f.target.querySelector('[data-fl-search]')).not.toBeNull();
      flip(f, true);
      expect(f.target.querySelector('[data-fl-search]')).toBeNull();
      expect(f.canvas.getAttribute('data-fl-read-only')).toBe('true');
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['g']));
      flip(f, false);
      dblClick(f, 90, 34);
      expect(f.target.querySelector('[data-fl-title-editor]')).not.toBeNull();
      flip(f, true);
      expect(f.target.querySelector('[data-fl-title-editor]')).toBeNull();
      expect(f.controller.getState().nodes[0]!.data.note).toBe('草稿'); // 取消不提交
      flip(f, false);
      rightClick(f, 90, 34);
      expect(f.target.querySelector('[data-fl-context-menu]')).not.toBeNull();
      flip(f, true);
      expect(f.target.querySelector('[data-fl-context-menu]')).toBeNull();
      expect(f.canvas.getAttribute('data-fl-read-only')).toBe('true');
      flip(f, false);
      expect(f.canvas.hasAttribute('data-fl-read-only')).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('保留面：tooltip/边高亮/aria/Tab 遍历/订阅通知/滚轮缩放/右键宿主项/聚焦调暗照常', () => {
    const f = mountView({
      extra: {
        contextMenuItems: [{ label: '宿主项' }],
        focus: { nodes: ['g'], dim: { nodes: ['p'] } },
      },
    });
    try {
      flip(f, true);
      // tooltip：悬停节点显形（纯读）
      firePointer(nodeBox(f, 'g') as HTMLElement, 'pointerover', { clientX: 50, clientY: 20 });
      flushSync();
      expect(f.target.querySelector('[data-fl-tooltip]')).not.toBeNull();
      // 点选+边邻接高亮
      let fired = 0;
      f.controller.subscribe(() => (fired += 1));
      clickCanvas(f, 90, 34);
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['g']));
      expect(fired).toBeGreaterThan(0); // 订阅通知照常
      const edge = f.target.querySelector('[data-fl-edge="e1"]')!;
      expect(edge.classList.contains('fl-edge-highlighted')).toBe(true);
      // aria：activedescendant 跟选中节点
      expect(f.canvas.getAttribute('role')).toBe('application');
      expect(f.canvas.getAttribute('aria-activedescendant')).toMatch(/-g$/);
      // Tab 遍历（命令面保留）
      f.canvas.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      );
      flushSync();
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['p']));
      // 滚轮缩放（视口域保留）
      f.canvas.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: -100,
          clientX: 10,
          clientY: 10,
        }),
      );
      flushSync();
      expect(f.controller.getViewport().scale).not.toBe(1);
      // 右键菜单与宿主项照开（库零预置项、不筛宿主项）
      rightClick(f, 900, 500);
      expect(f.target.querySelector('[data-fl-context-menu]')).not.toBeNull();
      expect(f.target.querySelector('[data-fl-ctx-item="宿主项"]')).not.toBeNull();
      // 聚焦/调暗属性钩不受只读影响（纯呈现旁挂）
      expect(nodeBox(f, 'g')!.hasAttribute('data-fl-focus')).toBe(true);
      expect(nodeBox(f, 'p')!.hasAttribute('data-fl-dim')).toBe(true);
    } finally {
      f.teardown();
    }
  });
});

describe('只读姿态·CanvasView prop 绑定语义（票 14）', () => {
  function mountProp(controller: CanvasController, readOnly?: boolean) {
    const target = document.createElement('div');
    document.body.appendChild(target);
    const props = createReadOnlyProps(controller, readOnly);
    const instance = mount(CanvasView, { target, props });
    flushSync();
    return {
      props,
      target,
      teardown: () => {
        unmount(instance);
        target.remove();
      },
    };
  }

  it('不传 prop 不碰槽：宿主先 setReadOnly(true) 再挂仍为 true；卸载也不复位', () => {
    const controller = createCanvasController({ registry, initialGraph: baseGraph() });
    controller.setReadOnly(true);
    const m = mountProp(controller);
    try {
      expect(controller.isReadOnly()).toBe(true);
      expect(m.target.querySelector('.fl-canvas')!.getAttribute('data-fl-read-only')).toBe('true');
    } finally {
      m.teardown();
    }
    expect(controller.isReadOnly()).toBe(true);
  });

  it('传 true 绑定并生效；卸载复位 false', () => {
    const controller = createCanvasController({ registry, initialGraph: baseGraph() });
    const m = mountProp(controller, true);
    expect(controller.isReadOnly()).toBe(true);
    m.teardown();
    expect(controller.isReadOnly()).toBe(false);
  });

  it('传 false 绑定 false；变更/变回 undefined/再变更均为声明式写槽', () => {
    const controller = createCanvasController({ registry, initialGraph: baseGraph() });
    controller.setReadOnly(true); // 宿主先置 true——prop false 挂载要接管
    const m = mountProp(controller, false);
    try {
      expect(controller.isReadOnly()).toBe(false);
      m.props.readOnly = true;
      flushSync();
      expect(controller.isReadOnly()).toBe(true);
      m.props.readOnly = undefined;
      flushSync();
      expect(controller.isReadOnly()).toBe(false); // 回到不表态=复位 false
      m.props.readOnly = true;
      flushSync();
      expect(controller.isReadOnly()).toBe(true);
    } finally {
      m.teardown();
    }
    expect(controller.isReadOnly()).toBe(false); // 卸载复位
  });
});
