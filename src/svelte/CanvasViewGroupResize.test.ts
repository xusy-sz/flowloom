// @vitest-environment jsdom
// CanvasView 组框缩放手势（票 12）：选中组出现八向手柄；拖动只改预览框（图不落、
// 零快照），松手按节点中心结算成员并恰一张快照（undo 同时回框与成员）；缩放吸附只
// 认边不认中心、SnapOptions.resize=false 关档；折叠组/只读不渲染手柄。jsdom 无
// PointerEvent 构造器——MouseEvent 携同型字段即可（CanvasViewGroup 系列先例）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { groupNodes } from '../kernel/index';
import type { CanvasGraphState, SnapOptions } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  groupBox: () => HTMLElement | null;
  handles: () => HTMLElement[];
  teardown: () => void;
}

/** a(0,0)/b(200,0) 成组 g1（框 -20,-20,400×88——右缘 380）；c(600,0) 组外（中心
 * 680、边 600/760）。 */
function mountView(options: { snap?: boolean | SnapOptions; readOnly?: boolean } = {}): Mounted {
  const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
  const base: CanvasGraphState = {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      { id: 'c', typeId: 'step', x: 600, y: 0, data: {} },
    ],
    edges: [{ id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } }],
    groups: [],
    subgraphs: [],
  };
  const graph = groupNodes({ registry }, base, 'g1', ['a', 'b']);
  const controller = createCanvasController({ registry, initialGraph: graph });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, {
    target,
    props: { controller, snap: options.snap, readOnly: options.readOnly ?? false },
  });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    groupBox: () => target.querySelector('[data-fl-group="g1"]'),
    handles: () => [...target.querySelectorAll<HTMLElement>('[data-fl-group-resize]')],
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

function fire(el: EventTarget, type: string, init: MouseEventInit = {}): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  flushSync();
}

/** 点组框空白（a/b 之间）选全体成员——手柄显现条件。 */
function selectGroup(f: Mounted): void {
  fire(f.canvas, 'pointerdown', { clientX: 180, clientY: 10, button: 0 });
  fire(f.canvas, 'pointerup', { clientX: 180, clientY: 10 });
}

function handle(f: Mounted, which: string): HTMLElement {
  const el = f.target.querySelector<HTMLElement>(`[data-fl-group-resize="${which}"]`);
  if (el === null) throw new Error(`缺少手柄 ${which}`);
  return el;
}

/** 起拖→移到→松手（pointer 事件全落在手柄上——捕获容错后 jsdom 照冒泡）。 */
function drag(
  f: Mounted,
  which: string,
  dx: number,
  options: { release?: boolean; alt?: boolean } = {},
): void {
  const { release = true, alt = false } = options;
  const el = handle(f, which);
  fire(el, 'pointerdown', { clientX: 380, clientY: 24, button: 0 });
  fire(el, 'pointermove', { clientX: 380 + dx, clientY: 24, altKey: alt });
  if (release) fire(el, 'pointerup', { clientX: 380 + dx, clientY: 24, altKey: alt });
}

function groupOf(f: Mounted) {
  return f.controller.getState().groups.find((g) => g.id === 'g1');
}

describe('CanvasView 组框缩放（票 12 手势）', () => {
  it('选中组出现八向手柄；未选中/折叠/只读不渲染', () => {
    const f = mountView();
    try {
      expect(f.handles()).toHaveLength(0); // 未选中
      selectGroup(f);
      expect(
        f
          .handles()
          .map((el) => el.dataset.flGroupResize)
          .sort(),
      ).toEqual(['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w'].sort());
      f.controller.toggleGroupCollapsed('g1');
      flushSync();
      expect(f.handles()).toHaveLength(0); // 折叠组禁用缩放
    } finally {
      f.teardown();
    }
    const ro = mountView({ readOnly: true });
    try {
      selectGroup(ro);
      expect(ro.handles()).toHaveLength(0); // 只读不渲染手柄
    } finally {
      ro.teardown();
    }
  });

  it('拖动只预览框（图/快照不动）；松手结算成员并恰一张快照，undo 同时回框与成员', () => {
    const f = mountView();
    try {
      selectGroup(f);
      drag(f, 'e', 320, { release: false }); // 右缘 380→700：c 中心 680 入框
      const preview = f.groupBox()!;
      expect(preview.style.width).toBe(`${700 + 20}px`); // 预览 = 新框
      expect(groupOf(f)).toMatchObject({ width: 400 }); // 图未落
      expect(f.controller.canUndo()).toBe(false);
      fire(handle(f, 'e'), 'pointerup', { clientX: 700, clientY: 24 });
      const group = groupOf(f);
      expect(group).toMatchObject({ x: -20, width: 720 });
      expect(group?.memberIds).toEqual(['a', 'b', 'c']); // c 中心入框加入
      expect(f.groupBox()!.style.width).toBe('720px');
      expect(f.controller.canUndo()).toBe(true);
      expect(f.controller.undo()).toBe(true);
      expect(groupOf(f)).toMatchObject({ width: 400 });
      expect(groupOf(f)?.memberIds).toEqual(['a', 'b']); // 框与成员同回
    } finally {
      f.teardown();
    }
  });

  it('成员中心出框移出（左缘右拖越过 a 中心）；连线与节点数据不变', () => {
    const f = mountView();
    try {
      selectGroup(f);
      const nodesBefore = f.controller.getState().nodes;
      drag(f, 'w', 120); // 左缘 -20→100：a 中心 80 出框、b 中心 280 仍在框内
      expect(groupOf(f)).toMatchObject({ x: 100, width: 280 });
      expect(groupOf(f)?.memberIds).toEqual(['b']);
      expect(f.controller.getState().nodes).toBe(nodesBefore); // 绝对坐标/素材身份原样
      expect(f.controller.getState().edges).toHaveLength(1);
      expect(f.controller.getSelectionState().selected.size).toBe(2); // 选区集不变
    } finally {
      f.teardown();
    }
  });

  it('缩放吸附只认边不认中心；SnapOptions.resize=false 关档', () => {
    const f = mountView({ snap: true });
    try {
      selectGroup(f);
      drag(f, 'e', 215, { release: false }); // 原始右缘 595 → 吸附 c 边 600
      expect(f.groupBox()!.style.width).toBe(`${600 + 20}px`);
      expect(f.target.querySelector('[data-fl-snap-guide="vertical"]')).not.toBeNull();
      fire(handle(f, 'e'), 'pointercancel');
      drag(f, 'e', 296, { release: false }); // 原始右缘 676：距 c 中心 680 仅 4，但只认边=不吸
      expect(f.groupBox()!.style.width).toBe(`${676 + 20}px`);
      fire(handle(f, 'e'), 'pointercancel');
    } finally {
      f.teardown();
    }
    const off = mountView({ snap: { resize: false } });
    try {
      selectGroup(off);
      drag(off, 'e', 215, { release: false }); // resize 关档：595 不吸到 600
      expect(off.groupBox()!.style.width).toBe(`${595 + 20}px`);
      fire(handle(off, 'e'), 'pointercancel');
    } finally {
      off.teardown();
    }
  });

  it('Alt 临时关吸附（spec §4.2）：同一拖动不吸到 c 边、零参考线；松开后下一帧恢复', () => {
    const f = mountView({ snap: true });
    try {
      selectGroup(f);
      drag(f, 'e', 215, { release: false, alt: true }); // 原始右缘 595 → 吸附边 600；Alt 按住=精确 595
      expect(f.groupBox()!.style.width).toBe(`${595 + 20}px`);
      expect(f.target.querySelector('[data-fl-snap-guide="vertical"]')).toBeNull();
      fire(handle(f, 'e'), 'pointermove', { clientX: 380 + 215, clientY: 24 }); // 松开 Alt
      expect(f.groupBox()!.style.width).toBe(`${600 + 20}px`);
      expect(f.target.querySelector('[data-fl-snap-guide="vertical"]')).not.toBeNull();
      fire(handle(f, 'e'), 'pointercancel');
    } finally {
      f.teardown();
    }
  });
});
