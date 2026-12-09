// @vitest-environment jsdom
// CanvasView 分组折叠挂载缝（票 10）：折叠钮悬浮/选中显现+aria-expanded；点击折叠=
// 成员节点与相关边不挂载（组内/跨界边）、组外节点/边保留；卡片显示成员数；展开复原
// 挂载；双击组头同义（不误开空白搜索面板）；空白双击行为不变；选中成员折叠后保持
// 选中但未挂载（已知边）；未挂载成员不再参与命中；恰一张快照 undo/redo；只读不渲染
// 折叠钮且双击组头不折叠。jsdom 无 PointerEvent 构造器——MouseEvent 携同型字段。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { GROUP_COLLAPSED_HEIGHT, GROUP_COLLAPSED_WIDTH, groupNodes } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { semanticHash } from '../kernel/serialize';
import type { CanvasGraphState } from '../kernel/types';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  groupBox: () => HTMLElement | null;
  toggle: () => HTMLButtonElement | null;
  teardown: () => void;
}

/** a(0,0)/b(200,0) 成组 g1（框 -20,-20,400×88）；c(600,0)/d(900,0) 组外。
 * e1 a→b 组内、e2 b→c 跨界、e3 c→d 组外。 */
function baseGraph(): CanvasGraphState {
  return {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      { id: 'c', typeId: 'step', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 'step', x: 900, y: 0, data: {} },
    ],
    edges: [
      { id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } },
      { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'c', portId: 'in' } },
      { id: 'e3', from: { nodeId: 'c', portId: 'out' }, to: { nodeId: 'd', portId: 'in' } },
    ],
    groups: [],
    subgraphs: [],
  };
}

function mountView(readOnly = false): Mounted {
  const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
  const graph = groupNodes({ registry }, baseGraph(), 'g1', ['a', 'b']);
  const controller = createCanvasController({ registry, initialGraph: graph });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller, readOnly } });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    groupBox: () => target.querySelector('[data-fl-group="g1"]'),
    toggle: () => target.querySelector('[data-fl-group="g1"] [data-fl-group-toggle]'),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

function fire(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

/** 折叠钮真实点击链：pointerdown→pointerup→click（自吞验证点）。 */
function clickToggle(f: Mounted): void {
  const btn = f.toggle()!;
  fire(btn, 'pointerdown', { button: 0 });
  fire(btn, 'pointerup', {});
  btn.click();
  flushSync();
}

function nodeBox(f: Mounted, id: string): HTMLElement | null {
  return f.target.querySelector(`.fl-node[data-fl-node="${id}"]`);
}

function edgePaths(f: Mounted): string[] {
  return [...f.target.querySelectorAll('.fl-edges path[data-fl-edge]')].map(
    (p) => p.getAttribute('data-fl-edge') ?? '',
  );
}

/** 组框空白点（a/b 之间、组内非节点面）——组框悬浮与点选成员共用。 */
const ON_BOX_GAP = { clientX: 180, clientY: 10 };

describe('CanvasView 分组折叠渲染（票 10）', () => {
  it('折叠钮悬浮显现（aria-expanded=true）；点击折叠=成员/相关边不挂载、卡片成员数、数据不变', () => {
    const f = mountView();
    try {
      const before = semanticHash(f.controller.toUiFormat());
      expect(f.toggle()).toBeNull(); // 未悬浮未选中：不出钮
      fire(f.canvas, 'pointermove', ON_BOX_GAP);
      flushSync();
      expect(f.toggle()).toBeInstanceOf(HTMLButtonElement);
      expect(f.toggle()!.getAttribute('aria-expanded')).toBe('true');
      expect(edgePaths(f)).toEqual(['e1', 'e2', 'e3']);
      clickToggle(f);
      const box = f.groupBox()!;
      expect(box.style.width).toBe(`${GROUP_COLLAPSED_WIDTH}px`);
      expect(box.style.height).toBe(`${GROUP_COLLAPSED_HEIGHT}px`);
      expect(box.dataset.flGroupCollapsed).toBe('true');
      expect(nodeBox(f, 'a')).toBeNull();
      expect(nodeBox(f, 'b')).toBeNull();
      expect(nodeBox(f, 'c')).not.toBeNull();
      expect(nodeBox(f, 'd')).not.toBeNull();
      expect(edgePaths(f)).toEqual(['e2', 'e3']); // 只隐藏组内边 e1；跨组边 e2 保留
      expect(box.querySelector('[data-fl-group-member-count]')?.textContent).toContain('2');
      expect(box.querySelector('.fl-group-arrow')).not.toBeNull();
      expect(f.toggle()!.getAttribute('aria-expanded')).toBe('false');
      // 图数据/选区/序列化不变
      expect(f.controller.getState().nodes).toHaveLength(4);
      expect(f.controller.getState().edges).toHaveLength(3);
      expect(f.controller.getState().groups[0]?.memberIds).toEqual(['a', 'b']);
      expect(semanticHash(f.controller.toUiFormat())).toBe(before);
    } finally {
      f.teardown();
    }
  });

  it('展开复原挂载（剔除关=全量）；两相位各恰一张快照（undo/redo 形态级）', () => {
    const f = mountView();
    try {
      f.controller.toggleGroupCollapsed('g1');
      flushSync();
      expect(nodeBox(f, 'a')).toBeNull();
      f.controller.toggleGroupCollapsed('g1');
      flushSync();
      expect(nodeBox(f, 'a')).not.toBeNull();
      expect(nodeBox(f, 'b')).not.toBeNull();
      expect(edgePaths(f)).toEqual(['e1', 'e2', 'e3']);
      expect(f.groupBox()!.style.width).toBe('400px'); // 原框复原
      f.controller.undo(); // 回折叠相
      flushSync();
      expect(nodeBox(f, 'a')).toBeNull();
      expect(f.groupBox()!.style.width).toBe(`${GROUP_COLLAPSED_WIDTH}px`);
      f.controller.undo(); // 回初始展开相
      flushSync();
      expect(nodeBox(f, 'a')).not.toBeNull();
      expect(f.controller.canUndo()).toBe(false); // 每次 toggle 恰一张
      f.controller.redo();
      flushSync();
      expect(nodeBox(f, 'a')).toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('双击组头=折叠钮同义（收卡片整盒）；真空白双击仍开搜索面板（行为不迁）', () => {
    const f = mountView();
    try {
      fire(f.canvas, 'dblclick', { clientX: 180, clientY: 0 });
      flushSync();
      expect(f.controller.getState().groups[0]?.collapsed).toBe(true);
      expect(f.target.querySelector('[data-fl-search]')).toBeNull(); // 组头不吃成空白
      fire(f.canvas, 'dblclick', { clientX: 100, clientY: 20 }); // 折叠卡片整盒都是头
      flushSync();
      expect(f.controller.getState().groups[0]?.collapsed).toBeUndefined();
      fire(f.canvas, 'dblclick', { clientX: 1200, clientY: 400 }); // 真空白：基线不变
      flushSync();
      expect(f.target.querySelector('[data-fl-search]')).not.toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('选中成员折叠后仍选中但未挂载；未挂载成员不再参与命中（点原位置不误选/不误拖）', () => {
    const f = mountView();
    try {
      fire(f.canvas, 'pointerdown', { button: 0, ...ON_BOX_GAP });
      fire(f.canvas, 'pointerup', ON_BOX_GAP);
      flushSync();
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['a', 'b']));
      expect(f.toggle()).not.toBeNull(); // 选中显现
      clickToggle(f);
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['a', 'b']));
      expect(nodeBox(f, 'a')).toBeNull();
      // 点折叠卡片（压缩盒）=组区命中（内核 hitTestGroup 吃卡片几何）→成员照旧全选
      fire(f.canvas, 'pointerdown', { button: 0, clientX: 100, clientY: 20 });
      fire(f.canvas, 'pointerup', { clientX: 100, clientY: 20 });
      flushSync();
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['a', 'b']));
      // 点 b 的原位置（折叠卡片外）——不命中未挂载成员，落空框选（零面积=空选）
      fire(f.canvas, 'pointerdown', { button: 0, clientX: 280, clientY: 24 });
      fire(f.canvas, 'pointerup', { clientX: 280, clientY: 24 });
      flushSync();
      expect(f.controller.getSelectionState().selected).toEqual(new Set());
      expect(f.controller.getState().nodes.find((n) => n.id === 'b')?.x).toBe(200); // 未被拖动
      // 组外节点照常可选（票 11 让位后 c 左移 180：600→420，点新位置）
      fire(f.canvas, 'pointerdown', { button: 0, clientX: 500, clientY: 24 });
      fire(f.canvas, 'pointerup', { clientX: 500, clientY: 24 });
      flushSync();
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['c']));
    } finally {
      f.teardown();
    }
  });

  it('只读姿态：折叠钮不渲染、双击组头不折叠（UI 拦手势）；程序化 toggle 恒放行', () => {
    const f = mountView(true);
    try {
      fire(f.canvas, 'pointermove', ON_BOX_GAP);
      flushSync();
      expect(f.toggle()).toBeNull();
      fire(f.canvas, 'dblclick', { clientX: 180, clientY: 0 });
      flushSync();
      expect(f.controller.getState().groups[0]?.collapsed).toBeUndefined();
      expect(f.controller.canUndo()).toBe(false);
      // 程序化面与其它布局命令同姿态：只读拦用户手势，不拦程序写。
      expect(f.controller.toggleGroupCollapsed('g1')).toBe(true);
      flushSync();
      expect(f.controller.getState().groups[0]?.collapsed).toBe(true);
      expect(f.controller.canUndo()).toBe(true);
    } finally {
      f.teardown();
    }
  });
});
