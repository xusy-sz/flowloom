// @vitest-environment jsdom
// `input.pointer` 声明式槽语义 + 只读姿态指针行为 + 复合命中同源（票 04）：undefined
// 不碰槽、部分对象按缺省归一（未指定键取缺省非沿用旧值）、变更即更新、卸载恢复
// 挂载前值、多画布独立；只读下平移/框选/点空白清选区照常；getContextHitAt 与右键
// 菜单同源。真事件路（jsdom + 真编译组件）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';
import type { CanvasInput } from './input-props';
import { createInputProps, type InputPropsState } from '../../fixtures/InputProps.svelte';

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** a(10,10)/b(210,10) 160×48；e1=a→b（端口行心 y=44）。 */
function makeController(): CanvasController {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 10, y: 10, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 210, y: 10, data: {} });
  graph = addEdge(graph, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return createCanvasController({ registry, initialGraph: graph });
}

interface Mounted {
  controller: CanvasController;
  props: InputPropsState;
  target: HTMLElement;
  canvas: HTMLElement;
  teardown: () => void;
}

interface MountOptions {
  input?: CanvasInput;
  readOnly?: boolean;
  reactive?: boolean;
}

function mountView(controller: CanvasController, options: MountOptions = {}): Mounted {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = createInputProps(controller, options.input);
  const mountProps =
    options.readOnly === undefined ? props : { ...props, readOnly: options.readOnly };
  const instance = mount(CanvasView, { target, props: mountProps });
  flushSync();
  let detached = false;
  return {
    controller,
    props,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    teardown: () => {
      if (detached) return;
      detached = true;
      unmount(instance);
      target.remove();
    },
  };
}

function fire(el: HTMLElement, type: string, init: MouseEventInit): boolean {
  return el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

const EMPTY = { clientX: 900, clientY: 500 };
const BOX_FROM = { clientX: 390, clientY: 0 };
const BOX_TO = { clientX: 220, clientY: 60 };

function dragBox(m: Mounted, from: MouseEventInit, to: MouseEventInit): void {
  fire(m.canvas, 'pointerdown', { button: 0, ...from });
  fire(m.canvas, 'pointermove', to);
  fire(m.canvas, 'pointerup', to);
  flushSync();
}

function clickNode(m: Mounted, at: { clientX: number; clientY: number }): void {
  fire(m.canvas, 'pointerdown', { button: 0, ...at });
  fire(m.canvas, 'pointerup', { ...at });
  flushSync();
}

const selectedIds = (m: Mounted): string[] => [...m.controller.getSelectionState().selected];

describe('input.pointer 声明式槽语义（票 04）', () => {
  it('undefined 不碰槽：挂载前宿主手调值原样保留（行为+数据钩），卸载也不冲掉', () => {
    const controller = makeController();
    controller.setInputPointer({ emptyDrag: 'box' });
    const m = mountView(controller);
    try {
      expect(controller.getInputPointer()).toEqual({ emptyDrag: 'box', boxModifier: 'ctrl' });
      expect(m.canvas.hasAttribute('data-fl-empty-drag')).toBe(false);
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, BOX_FROM, BOX_TO); // 宿主手调=box：plain 拖仍框选
      expect(selectedIds(m)).toEqual(['b']);
      expect(controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
    } finally {
      m.teardown();
    }
    expect(controller.getInputPointer()).toEqual({ emptyDrag: 'box', boxModifier: 'ctrl' });
  });

  it('部分对象只覆盖指定项：未指定键取缺省，不沿用挂载前/上一次值', () => {
    const controller = makeController();
    controller.setInputPointer({ emptyDrag: 'box', boxModifier: 'meta' });
    const m = mountView(controller, { input: { pointer: { boxModifier: 'alt' } } });
    try {
      // emptyDrag 未指定→缺省 pan（不是挂载前的 box）
      expect(controller.getInputPointer()).toEqual({ emptyDrag: 'pan', boxModifier: 'alt' });
      expect(m.canvas.getAttribute('data-fl-empty-drag')).toBe('pan');
      m.props.input = { pointer: {} };
      flushSync();
      expect(controller.getInputPointer()).toEqual({ emptyDrag: 'pan', boxModifier: 'ctrl' });
      m.props.input = undefined; // 回 undefined=恢复挂载前值（box/meta）
      flushSync();
      expect(controller.getInputPointer()).toEqual({ emptyDrag: 'box', boxModifier: 'meta' });
      expect(m.canvas.hasAttribute('data-fl-empty-drag')).toBe(false);
    } finally {
      m.teardown();
    }
  });

  it('变更即更新：box↔pan 双向切换走 prop 重跑，data 钩与路由同源随动', () => {
    const controller = makeController();
    const m = mountView(controller, { input: { pointer: { emptyDrag: 'box' } } });
    try {
      expect(m.canvas.hasAttribute('data-fl-empty-drag')).toBe(false);
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, BOX_FROM, BOX_TO);
      expect(selectedIds(m)).toEqual(['b']); // box 档行为
      m.props.input = { pointer: { emptyDrag: 'pan' } };
      flushSync();
      expect(m.canvas.getAttribute('data-fl-empty-drag')).toBe('pan');
      clickNode(m, { clientX: 90, clientY: 34 });
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointermove', { clientX: 940, clientY: 520 });
      fire(m.canvas, 'pointerup', { clientX: 940, clientY: 520 });
      flushSync();
      expect(controller.getViewport()).toEqual({ scale: 1, offsetX: -40, offsetY: -20 });
      expect(selectedIds(m)).toEqual(['a']); // 平移不动选区
      // 再切回 box：数据钩摘除与路由回框选必须同时发生（复核 C 的同源证明）
      m.props.input = { pointer: { emptyDrag: 'box' } };
      flushSync();
      expect(m.canvas.hasAttribute('data-fl-empty-drag')).toBe(false);
      dragBox(m, BOX_FROM, BOX_TO);
      expect(selectedIds(m)).toEqual(['b']); // 路由确已回 box（替换框选）
      expect(controller.getViewport()).toEqual({ scale: 1, offsetX: -40, offsetY: -20 });
    } finally {
      m.teardown();
    }
  });

  it('卸载恢复挂载前值（非硬复位）', () => {
    const controller = makeController();
    controller.setInputPointer({ emptyDrag: 'box', boxModifier: 'alt' });
    const m = mountView(controller, { input: { pointer: { emptyDrag: 'pan' } } });
    expect(controller.getInputPointer()).toEqual({ emptyDrag: 'pan', boxModifier: 'ctrl' });
    m.teardown();
    expect(controller.getInputPointer()).toEqual({ emptyDrag: 'box', boxModifier: 'alt' });
  });

  it('多画布独立：A box B pan 互不串扰；卸载 A 不影响 B', () => {
    const a = mountView(makeController(), { input: { pointer: { emptyDrag: 'box' } } });
    const b = mountView(makeController(), { input: { pointer: { emptyDrag: 'pan' } } });
    try {
      expect(a.canvas.hasAttribute('data-fl-empty-drag')).toBe(false);
      expect(b.canvas.getAttribute('data-fl-empty-drag')).toBe('pan');
      clickNode(a, { clientX: 90, clientY: 34 });
      dragBox(a, BOX_FROM, BOX_TO);
      expect(selectedIds(a)).toEqual(['b']);
      expect(a.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
      clickNode(b, { clientX: 90, clientY: 34 });
      fire(b.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(b.canvas, 'pointermove', { clientX: 940, clientY: 520 });
      fire(b.canvas, 'pointerup', { clientX: 940, clientY: 520 });
      flushSync();
      expect(b.controller.getViewport()).toEqual({ scale: 1, offsetX: -40, offsetY: -20 });
      expect(selectedIds(b)).toEqual(['a']);
      a.teardown();
      expect(b.controller.getInputPointer()).toEqual({ emptyDrag: 'pan', boxModifier: 'ctrl' });
      expect(b.canvas.getAttribute('data-fl-empty-drag')).toBe('pan');
    } finally {
      a.teardown(); // 幂等
      b.teardown();
    }
  });
});

describe('只读姿态下指针缺省照常（票 04）', () => {
  it('只读：plain 拖空白=平移、Ctrl 拖=替换框选、点空白=清选区（零快照）', () => {
    const m = mountView(makeController(), { readOnly: true });
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      expect(selectedIds(m)).toEqual(['a']);
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointermove', { clientX: 940, clientY: 520 });
      fire(m.canvas, 'pointerup', { clientX: 940, clientY: 520 });
      flushSync();
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: -40, offsetY: -20 });
      expect(selectedIds(m)).toEqual(['a']); // 平移不动选区
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, { ...BOX_FROM, ctrlKey: true }, BOX_TO);
      expect(selectedIds(m)).toEqual(['b']); // 框选照常（替换）
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointerup', { ...EMPTY });
      flushSync();
      expect(selectedIds(m)).toEqual([]); // 点空白清选区
      expect(m.controller.canUndo()).toBe(false);
    } finally {
      m.teardown();
    }
  });
});

describe('getContextHitAt 与右键菜单同源（票 04）', () => {
  it('节点/端口/边/空白四点判别一致', () => {
    const m = mountView(makeController());
    try {
      const points: Array<[number, number, string]> = [
        [90, 34, 'node'],
        [10, 44, 'port'],
        [190, 44, 'edge'],
        [900, 500, 'empty'],
      ];
      for (const [x, y, kind] of points) {
        expect(m.controller.getContextHitAt(x, y).kind).toBe(kind);
        m.controller.dispatchInput({ type: 'contextmenu', x, y, modifiers: [] });
        expect(m.controller.getContextMenuState()!.hit).toEqual(m.controller.getContextHitAt(x, y));
        m.controller.closeContextMenu();
      }
    } finally {
      m.teardown();
    }
  });
});
