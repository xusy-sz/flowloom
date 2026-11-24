// @vitest-environment jsdom
// CanvasView focus/dim 呈现通道挂载缝（票 13，吃 07 定稿）：画布级 prop 单入口
// `focus?: FocusSet | null`——成员 `data-fl-focus`、点名调暗 `data-fl-dim`、画布根
// `data-fl-focus-active`；逐元素查表（不校验 id、不特判空集）、零内建视觉、零
// `--fl-*` 变量、零 controller 面、零快照/undo/semanticHash 污染。不传 prop=存量
// 零变化（无旗标无成员属性）；活图更新=宿主换对象引用（$state 代理 props 夹具）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph, semanticHash } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';
import { createFocusProps, type FocusPropsState } from '../../fixtures/FocusProps.svelte';
import type { FocusSet } from './focus-props';

interface Mounted {
  controller: CanvasController;
  props: FocusPropsState;
  target: HTMLElement;
  canvas: HTMLElement;
  node: (id: string) => HTMLElement;
  edge: (id: string) => SVGPathElement;
  arrow: (id: string) => SVGPathElement;
  teardown: () => void;
}

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** a(10,10)/b(300,10)/c(600,10)；e1=a→b、e2=b→c（节点默认 160×44）。 */
function createController(): CanvasController {
  let graph = createGraph();
  for (const [id, x] of [
    ['a', 10],
    ['b', 300],
    ['c', 600],
  ] as const) {
    graph = addNode(graph, { id, typeId: 'step', x, y: 10, data: {} });
  }
  graph = addEdge(graph, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  graph = addEdge(graph, {
    id: 'e2',
    from: { nodeId: 'b', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
  });
  return createCanvasController({ registry, initialGraph: graph });
}

/** 挂载画布：initial 缺省=不传 focus prop；null=显式关闭；对象=打开。 */
function mountView(controller: CanvasController, initial?: FocusSet | null): Mounted {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = createFocusProps(controller, initial);
  const instance = mount(CanvasView, { target, props });
  flushSync();
  return {
    controller,
    props,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    node: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`)!,
    edge: (id) => target.querySelector(`[data-fl-edge="${id}"]`)!,
    arrow: (id) => target.querySelector(`[data-fl-arrow="${id}"]`)!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 成员/旗标属性总清单（基线零面与落点集合断言共用）。 */
function focusAttrs(root: ParentNode): string[] {
  return [...root.querySelectorAll('[data-fl-focus], [data-fl-dim], [data-fl-focus-active]')].map(
    (el) =>
      [...el.attributes]
        .map((attr) => attr.name)
        .filter((name) => name.startsWith('data-fl-focus') || name === 'data-fl-dim')
        .join(','),
  );
}

/** 基线逐字对照面：挂载随机 id 前缀归一（只动 DOM id，不碰 fl-* 类名；其余原样）。 */
function stableHtml(target: HTMLElement): string {
  return target.innerHTML.replace(/id="fl-[a-z0-9]+-/g, 'id="fl-PREFIX-');
}

/** jsdom 无 PointerEvent：MouseEvent 携同型字段足够（管线只读 clientX/Y/button）。 */
function firePointer(el: HTMLElement, type: string, init: MouseEventInit): boolean {
  return el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

describe('CanvasView focus/dim 呈现通道（票 13）', () => {
  it('不传 prop / null：无旗标无成员属性，DOM 与基线逐字一致，零 focus/dim 变量', () => {
    const bare = mountView(createController());
    const baseline = stableHtml(bare.target);
    try {
      expect(focusAttrs(bare.target)).toEqual([]);
      expect(baseline).not.toMatch(/--fl-(focus|dim)/);
    } finally {
      bare.teardown();
    }
    const nulled = mountView(createController(), null);
    try {
      expect(focusAttrs(nulled.target)).toEqual([]);
      expect(stableHtml(nulled.target)).toBe(baseline);
    } finally {
      nulled.teardown();
    }
  });

  it('成员落点：节点根/边轨道（含箭头）/画布根各自只标自己的 id', () => {
    const f = mountView(createController(), { nodes: ['a'], edges: ['e1'] });
    try {
      expect(f.canvas.hasAttribute('data-fl-focus-active')).toBe(true);
      expect(f.node('a').getAttribute('data-fl-focus')).toBe('');
      expect(f.node('b').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.node('c').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.edge('e1').getAttribute('data-fl-focus')).toBe('');
      expect(f.arrow('e1').getAttribute('data-fl-focus')).toBe('');
      expect(f.edge('e2').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.arrow('e2').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.target.querySelectorAll('[data-fl-dim]').length).toBe(0);
    } finally {
      f.teardown();
    }
  });

  it('空集：画布根旗标亮、零成员标记（库不特判空集）', () => {
    const f = mountView(createController(), { nodes: [] });
    try {
      expect(f.canvas.hasAttribute('data-fl-focus-active')).toBe(true);
      expect(f.target.querySelectorAll('[data-fl-focus], [data-fl-dim]').length).toBe(0);
    } finally {
      f.teardown();
    }
  });

  it('换对象引用即更新：成员增删 diff 正确；撤 null 全拆、回空集旗标复亮', () => {
    const f = mountView(createController(), { nodes: ['a'], edges: ['e1'] });
    try {
      f.props.focus = { nodes: ['b'], edges: ['e2'] };
      flushSync();
      expect(f.node('a').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.node('b').getAttribute('data-fl-focus')).toBe('');
      expect(f.edge('e1').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.edge('e2').getAttribute('data-fl-focus')).toBe('');
      expect(f.canvas.hasAttribute('data-fl-focus-active')).toBe(true);
      f.props.focus = null;
      flushSync();
      expect(focusAttrs(f.target)).toEqual([]);
      f.props.focus = { nodes: [] };
      flushSync();
      expect(f.canvas.hasAttribute('data-fl-focus-active')).toBe(true);
      expect(f.target.querySelectorAll('[data-fl-focus], [data-fl-dim]').length).toBe(0);
    } finally {
      f.teardown();
    }
  });

  it('无效 id 静默无效：图上不存在的节点/边 id 零标记、不炸', () => {
    const f = mountView(createController(), {
      nodes: ['ghost'],
      edges: ['nope'],
      dim: { nodes: ['ghost'], edges: ['nope'] },
    });
    try {
      expect(f.canvas.hasAttribute('data-fl-focus-active')).toBe(true);
      expect(f.target.querySelectorAll('[data-fl-focus], [data-fl-dim]').length).toBe(0);
      expect(f.node('a').isConnected).toBe(true);
    } finally {
      f.teardown();
    }
  });

  it('dim 袋独立：无聚焦成员也照落 data-fl-dim；同 id 兼属两袋时两属性并存（库不仲裁）', () => {
    const f = mountView(createController(), { nodes: [], dim: { nodes: ['b'], edges: ['e2'] } });
    try {
      expect(f.node('b').getAttribute('data-fl-dim')).toBe('');
      expect(f.node('b').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.edge('e2').getAttribute('data-fl-dim')).toBe('');
      expect(f.arrow('e2').getAttribute('data-fl-dim')).toBe('');
      expect(f.node('a').hasAttribute('data-fl-dim')).toBe(false);
      expect(f.edge('e1').hasAttribute('data-fl-dim')).toBe(false);
      f.props.focus = { nodes: ['b'], dim: { nodes: ['b'] } };
      flushSync();
      expect(f.node('b').hasAttribute('data-fl-focus')).toBe(true);
      expect(f.node('b').hasAttribute('data-fl-dim')).toBe(true);
    } finally {
      f.teardown();
    }
  });

  it('selected 与 focus 独立可叠加：同一节点两态同时在场，换聚焦不夺选区', () => {
    const f = mountView(createController(), { nodes: ['a'] });
    try {
      firePointer(f.canvas, 'pointerdown', { button: 0, clientX: 90, clientY: 32 });
      firePointer(f.canvas, 'pointerup', { button: 0, clientX: 90, clientY: 32 });
      flushSync();
      expect(f.node('a').classList.contains('fl-selected')).toBe(true);
      expect(f.node('a').hasAttribute('data-fl-focus')).toBe(true);
      f.props.focus = { nodes: ['b'] };
      flushSync();
      expect(f.node('a').classList.contains('fl-selected')).toBe(true);
      expect(f.node('a').hasAttribute('data-fl-focus')).toBe(false);
      expect(f.node('b').hasAttribute('data-fl-focus')).toBe(true);
      expect(f.node('b').classList.contains('fl-selected')).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('导出中性：focus/dim 不进 SVG，产物与无 prop 逐字相同（零属性零变量）', () => {
    const f = mountView(createController());
    try {
      const neutral = f.controller.exportSVG();
      f.props.focus = { nodes: ['a'], edges: ['e1'], dim: { nodes: ['b'] } };
      flushSync();
      expect(f.controller.exportSVG()).toBe(neutral);
      expect(neutral).not.toMatch(/data-fl-(focus|dim)/);
      expect(neutral).not.toMatch(/--fl-(focus|dim)/);
    } finally {
      f.teardown();
    }
  });

  it('多实例各自 prop：同 controller 两画布各自聚焦互不干扰', () => {
    const controller = createController();
    const a = mountView(controller, { nodes: ['a'] });
    const b = mountView(controller, { nodes: ['b'] });
    try {
      expect(a.node('a').hasAttribute('data-fl-focus')).toBe(true);
      expect(a.node('b').hasAttribute('data-fl-focus')).toBe(false);
      expect(b.node('b').hasAttribute('data-fl-focus')).toBe(true);
      expect(b.node('a').hasAttribute('data-fl-focus')).toBe(false);
      a.props.focus = { nodes: ['c'] };
      flushSync();
      expect(a.node('c').hasAttribute('data-fl-focus')).toBe(true);
      expect(b.node('c').hasAttribute('data-fl-focus')).toBe(false);
      expect(b.node('b').hasAttribute('data-fl-focus')).toBe(true);
    } finally {
      a.teardown();
      b.teardown();
    }
  });

  it('零快照/undo/semanticHash 污染：多轮翻动后账本逐字不变、node.data 不被写', () => {
    const f = mountView(createController());
    try {
      const uiBefore = JSON.stringify(f.controller.toUiFormat());
      const hashBefore = semanticHash(f.controller.toUiFormat());
      for (const focus of [
        { nodes: ['a'] },
        { nodes: ['b'], dim: { nodes: ['c'] } },
        { nodes: [] },
        null,
      ] as const) {
        f.props.focus = focus;
        flushSync();
      }
      expect(f.controller.canUndo()).toBe(false);
      expect(f.controller.canRedo()).toBe(false);
      expect(JSON.stringify(f.controller.toUiFormat())).toBe(uiBefore);
      expect(semanticHash(f.controller.toUiFormat())).toBe(hashBefore);
      expect(f.controller.getState().nodes.every((n) => Object.keys(n.data).length === 0)).toBe(
        true,
      );
    } finally {
      f.teardown();
    }
  });
});
