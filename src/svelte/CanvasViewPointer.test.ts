// @vitest-environment jsdom
// CanvasView 指针拖动缺省（票 04，spec §5.2 / P1–P4）：空画布 plain 左键拖=平移、
// Ctrl+拖=替换框选、Shift+拖=追加框选、plain 点空白=清选区、emptyDrag:'box' 逐字
// 回到 1.33.0。真事件路（jsdom + 真编译组件；MouseEvent 携同型字段——无 PointerEvent
// 构造器先例）。夹具 InputProps.svelte.ts=$state 代理 props（input 变更重跑 $effect）。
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

/** a(10,10)/b(210,10) 160×48；e1=a→b（两节点间空白=180..210 窄带，大空白在下方）。 */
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

function mountView(controller: CanvasController, input?: CanvasInput): Mounted {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = createInputProps(controller, input);
  const instance = mount(CanvasView, { target, props });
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

/** jsdom 无 PointerEvent：MouseEvent 携同型字段（既有先例同款降级）。 */
function fire(el: HTMLElement, type: string, init: MouseEventInit): boolean {
  return el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

/** 空白大点（节点下方；jsdom rect 全零即画布本地坐标）。 */
const EMPTY = { clientX: 900, clientY: 500 };

const selectedIds = (m: Mounted): string[] => [...m.controller.getSelectionState().selected];

function clickNode(
  m: Mounted,
  at: { clientX: number; clientY: number },
  mods: MouseEventInit = {},
) {
  fire(m.canvas, 'pointerdown', { button: 0, ...at, ...mods });
  fire(m.canvas, 'pointerup', { ...at, ...mods });
  flushSync();
}

/** 从 b 右侧空白拖到 b 左下：框覆盖 b 不覆盖 a。 */
const BOX_FROM = { clientX: 390, clientY: 0 };
const BOX_TO = { clientX: 220, clientY: 60 };

function dragBox(m: Mounted, from: MouseEventInit, to: MouseEventInit): void {
  fire(m.canvas, 'pointerdown', { button: 0, ...from });
  fire(m.canvas, 'pointermove', to);
  fire(m.canvas, 'pointerup', to);
  flushSync();
}

describe('P4 emptyDrag=box 逐字回到 1.33.0（票 04 兼容档）', () => {
  it('plain 拖空白=框选（无平移）；Ctrl 追加非替换；plain 点空白清选区', () => {
    const m = mountView(makeController(), { pointer: { emptyDrag: 'box' } });
    try {
      expect(m.canvas.hasAttribute('data-fl-empty-drag')).toBe(false);
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, BOX_FROM, BOX_TO);
      expect(selectedIds(m)).toEqual(['b']); // plain 拖=框选
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
      clickNode(m, { clientX: 90, clientY: 34 }); // 回到只选 a
      dragBox(m, { ...BOX_FROM, ctrlKey: true }, BOX_TO);
      expect(selectedIds(m).sort()).toEqual(['a', 'b']); // 旧档 Ctrl=追加
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointerup', { ...EMPTY });
      flushSync();
      expect(selectedIds(m)).toEqual([]);
    } finally {
      m.teardown();
    }
  });

  it('Shift 追加；boxModifier 在该档忽略（meta 修饰也走既有选区语义）', () => {
    const m = mountView(makeController(), {
      pointer: { emptyDrag: 'box', boxModifier: 'meta' },
    });
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, { ...BOX_FROM, shiftKey: true }, BOX_TO);
      expect(selectedIds(m).sort()).toEqual(['a', 'b']);
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, { ...BOX_FROM, metaKey: true }, BOX_TO);
      expect(selectedIds(m)).toEqual(['b']); // meta 非追加键=旧档替换框选
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
    } finally {
      m.teardown();
    }
  });
});

describe('P2 修饰键：boxModifier+空白=替换框选、Shift+空白=追加、节点修饰语义不变（票 04）', () => {
  it('Ctrl+拖空白=替换框选：现选被清、按下即空基底起框，松手只留框内节点', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 }); // 选 a
      expect(selectedIds(m)).toEqual(['a']);
      dragBox(m, { ...BOX_FROM, ctrlKey: true }, BOX_TO);
      expect(selectedIds(m)).toEqual(['b']); // 替换而非追加
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
    } finally {
      m.teardown();
    }
  });

  it('Shift+拖空白=追加框选：现选保留为基底，松手=基底∪框内', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, { ...BOX_FROM, shiftKey: true }, BOX_TO);
      expect(selectedIds(m).sort()).toEqual(['a', 'b']);
    } finally {
      m.teardown();
    }
  });

  it('Ctrl+Shift+拖空白=追加（boxModifier 剥掉后 Shift 仍在，非替换）', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, { ...BOX_FROM, ctrlKey: true, shiftKey: true }, BOX_TO);
      expect(selectedIds(m).sort()).toEqual(['a', 'b']);
    } finally {
      m.teardown();
    }
  });

  it('Ctrl/Shift 点节点语义不变：Ctrl 切换、Shift 追加；修饰按压不起平移也不起拖', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 }, { ctrlKey: true });
      clickNode(m, { clientX: 290, clientY: 34 }, { shiftKey: true });
      expect(selectedIds(m).sort()).toEqual(['a', 'b']);
      clickNode(m, { clientX: 90, clientY: 34 }, { ctrlKey: true });
      expect(selectedIds(m)).toEqual(['b']); // Ctrl 再点 a=切换出
      fire(m.canvas, 'pointerdown', { button: 0, clientX: 290, clientY: 34, shiftKey: true });
      fire(m.canvas, 'pointermove', { clientX: 330, clientY: 34 });
      fire(m.canvas, 'pointerup', { clientX: 330, clientY: 34 });
      flushSync();
      expect(selectedIds(m)).toEqual([]); // Shift 再点已选 b=切换出（既有 additive 语义）
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
      expect(m.controller.getState().nodes.find((n) => n.id === 'b')!.x).toBe(210); // 不起拖
    } finally {
      m.teardown();
    }
  });

  it('boxModifier=meta：Meta+拖=替换；Ctrl+拖走既有语义（追加），不被默认档劫持', () => {
    const m = mountView(makeController(), { pointer: { boxModifier: 'meta' } });
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      dragBox(m, { ...BOX_FROM, metaKey: true }, BOX_TO);
      expect(selectedIds(m)).toEqual(['b']); // Meta=替换档
      clickNode(m, { clientX: 90, clientY: 34 }, { ctrlKey: true });
      expect(selectedIds(m).sort()).toEqual(['a', 'b']);
      dragBox(m, { ...BOX_FROM, ctrlKey: true }, BOX_TO);
      expect(selectedIds(m).sort()).toEqual(['a', 'b']); // Ctrl 非 boxModifier→既有追加
    } finally {
      m.teardown();
    }
  });
});

describe('P3 点空白清选区 / ≤3px 死区 / 双击兼容（票 04）', () => {
  it('plain 点空白=清选区：合成点击对走选区机既有「点空白清场」，非平移', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      expect(selectedIds(m)).toEqual(['a']);
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointerup', { ...EMPTY });
      flushSync();
      expect(selectedIds(m)).toEqual([]);
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
      expect(m.controller.canUndo()).toBe(false);
    } finally {
      m.teardown();
    }
  });

  it('≤3px 抖动仍算点击：清选区、零平移、无 panning 态', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointermove', { clientX: EMPTY.clientX + 3, clientY: EMPTY.clientY });
      flushSync();
      expect(m.canvas.className).not.toContain('fl-panning');
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
      fire(m.canvas, 'pointerup', { clientX: EMPTY.clientX + 3, clientY: EMPTY.clientY });
      flushSync();
      expect(selectedIds(m)).toEqual([]);
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
    } finally {
      m.teardown();
    }
  });

  it('越过死区才起平移：4px 移动进入 panning，松开不清选区', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 });
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointermove', { clientX: EMPTY.clientX + 4, clientY: EMPTY.clientY });
      flushSync();
      expect(m.canvas.className).toContain('fl-panning');
      expect(m.controller.getViewport().offsetX).toBe(-4);
      fire(m.canvas, 'pointerup', { clientX: EMPTY.clientX + 4, clientY: EMPTY.clientY });
      flushSync();
      expect(m.canvas.className).not.toContain('fl-panning');
      expect(selectedIds(m)).toEqual(['a']); // 平移不是点击：选区不变
    } finally {
      m.teardown();
    }
  });

  it('双击兼容：两次空白点击各 ≤3px 不产生平移，native dblclick 仍开搜索面板', () => {
    const m = mountView(makeController());
    try {
      for (let i = 0; i < 2; i++) {
        fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
        fire(m.canvas, 'pointerup', { ...EMPTY });
      }
      fire(m.canvas, 'dblclick', { ...EMPTY });
      flushSync();
      expect(m.target.querySelector('[data-fl-search]')).not.toBeNull();
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
    } finally {
      m.teardown();
    }
  });
});

describe('P1 缺省空画布 plain 左键拖=平移（票 04）', () => {
  it('拖动越过死区：视口偏移随动、选区不变、图零写零快照；根带 data-fl-empty-drag=pan', () => {
    const m = mountView(makeController());
    try {
      clickNode(m, { clientX: 90, clientY: 34 }); // 先选中 a
      expect(selectedIds(m)).toEqual(['a']);
      const graphBefore = m.controller.getState();
      expect(m.canvas.getAttribute('data-fl-empty-drag')).toBe('pan');
      fire(m.canvas, 'pointerdown', { button: 0, ...EMPTY });
      fire(m.canvas, 'pointermove', { clientX: EMPTY.clientX + 40, clientY: EMPTY.clientY + 20 });
      flushSync();
      expect(m.controller.getViewport()).toEqual({ scale: 1, offsetX: -40, offsetY: -20 });
      expect(m.canvas.className).toContain('fl-panning');
      fire(m.canvas, 'pointerup', { clientX: EMPTY.clientX + 40, clientY: EMPTY.clientY + 20 });
      flushSync();
      expect(m.canvas.className).not.toContain('fl-panning');
      expect(selectedIds(m)).toEqual(['a']); // 平移不动选区
      expect(m.controller.getState()).toBe(graphBefore); // 图零写
      expect(m.controller.canUndo()).toBe(false); // 零快照
    } finally {
      m.teardown();
    }
  });
});
