// @vitest-environment jsdom
// CanvasView 拖拽吸附端到端（票 08）：缺省关零 DOM、单节点吸附+参考线（世界坐标/
// pointer-events:none/节点之上）、Alt 临时关吸附、Alt 拖拽复制松开后吸附、组/多选
// 包围盒吸附、程序化移动不吸附、只读零写图、一次手势一张快照。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { GROUP_PADDING, addNode, createGraph, groupNodes } from '../kernel/index';
import type { CanvasGraphState, SnapOptions } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  teardown: () => void;
}

interface MountOptions {
  snap?: boolean | SnapOptions;
  readOnly?: boolean;
}

/** 建图（节点默认 160×48）+ 挂载 CanvasView；snap/readOnly 缺省不传。 */
function mountGraph(graph: CanvasGraphState, options: MountOptions = {}): Mounted {
  const controller = createCanvasController({ registry, initialGraph: graph });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = {
    controller,
    ...(options.snap === undefined ? {} : { snap: options.snap }),
    ...(options.readOnly === undefined ? {} : { readOnly: options.readOnly }),
  };
  const instance = mount(CanvasView, { target, props });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 两节点 a(0,0)/b(400,0)——a 右缘拖到 b 左缘差 8px 即吸附。 */
function abGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 400, y: 0, data: {} });
  return graph;
}

/** 三节点 a(0,0)/b(200,0)/c(600,0)。 */
function abcGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 200, y: 0, data: {} });
  graph = addNode(graph, { id: 'c', typeId: 'step', x: 600, y: 0, data: {} });
  return graph;
}

/** 同图 + 组 g1{a,b}（成员包围盒 0..360）。 */
function groupedGraph(): CanvasGraphState {
  return groupNodes({ registry }, abcGraph(), 'g1', ['a', 'b']);
}

function fire(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

/** 按下（可选修饰键）→flush。 */
function down(m: Mounted, x: number, y: number, init: MouseEventInit = {}): void {
  fire(m.canvas, 'pointerdown', { button: 0, clientX: x, clientY: y, ...init });
  flushSync();
}

/** 移动→flush。 */
function move(m: Mounted, x: number, y: number, init: MouseEventInit = {}): void {
  fire(m.canvas, 'pointermove', { clientX: x, clientY: y, ...init });
  flushSync();
}

/** 松开→flush。 */
function up(m: Mounted, x: number, y: number): void {
  fire(m.canvas, 'pointerup', { clientX: x, clientY: y });
  flushSync();
}

const nodeX = (m: Mounted, id: string): number | undefined =>
  m.controller.getState().nodes.find((node) => node.id === id)?.x;

const guidesRoot = (m: Mounted): HTMLElement | null =>
  m.target.querySelector('[data-fl-snap-guides]');

const guideOf = (m: Mounted, axis: 'vertical' | 'horizontal'): HTMLElement | null =>
  m.target.querySelector(`[data-fl-snap-guide="${axis}"]`);

describe('CanvasView.snap 缺省与单节点吸附（票 08）', () => {
  it('缺省不传=零行为/零 DOM：拖动精确跟手，无参考线，仍一张快照', () => {
    const m = mountGraph(abGraph());
    try {
      down(m, 10, 10);
      move(m, 242, 10);
      up(m, 242, 10);
      expect(nodeX(m, 'a')).toBe(232);
      expect(guidesRoot(m)).toBeNull();
      expect(m.controller.canUndo()).toBe(true);
      expect(m.controller.undo()).toBe(true);
      expect(nodeX(m, 'a')).toBe(0);
      expect(m.controller.canUndo()).toBe(false);
    } finally {
      m.teardown();
    }
  });

  it('开启吸附：右缘贴 b 左缘（dx=232→240），参考线世界坐标+pointer-events:none+节点之上', () => {
    const m = mountGraph(abGraph(), { snap: true });
    try {
      down(m, 10, 10);
      move(m, 242, 10);
      expect(nodeX(m, 'a')).toBe(240);
      const root = guidesRoot(m);
      expect(root).not.toBeNull();
      expect(root?.style.pointerEvents).toBe('none');
      expect(guideOf(m, 'vertical')?.style.left).toBe('400px');
      expect(guideOf(m, 'horizontal')?.style.top).toBe('0px');
      const world = m.target.querySelector('.fl-world')!;
      const lastNode = [...world.querySelectorAll('.fl-node')].at(-1);
      expect(lastNode).toBeDefined();
      expect(
        lastNode!.compareDocumentPosition(root!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      up(m, 242, 10);
      expect(guidesRoot(m)).toBeNull();
      expect(m.controller.undo()).toBe(true);
      expect(nodeX(m, 'a')).toBe(0);
    } finally {
      m.teardown();
    }
  });

  it('对象档 thresholdPx 生效：阈值收到 4 屏幕 px 时 8px 差不再吸附', () => {
    const m = mountGraph(abGraph(), { snap: { thresholdPx: 4 } });
    try {
      down(m, 10, 10);
      move(m, 242, 10);
      expect(nodeX(m, 'a')).toBe(232);
      expect(guideOf(m, 'vertical')).toBeNull();
      up(m, 242, 10);
    } finally {
      m.teardown();
    }
  });
});

describe('Alt 与票 03 复制手势的相位分层（票 08）', () => {
  it('pointer-move 按住 Alt=临时关吸附；松开后下一帧恢复吸附', () => {
    const m = mountGraph(abGraph(), { snap: true });
    try {
      down(m, 10, 10);
      move(m, 242, 10, { altKey: true });
      expect(nodeX(m, 'a')).toBe(232);
      expect(guidesRoot(m)).toBeNull();
      move(m, 252, 10); // 松开 Alt：raw 位置 242，右缘 402 距 400 差 2 → 吸附
      expect(nodeX(m, 'a')).toBe(240);
      expect(guideOf(m, 'vertical')?.style.left).toBe('400px');
      up(m, 252, 10);
    } finally {
      m.teardown();
    }
  });

  it('Alt 拖拽越阈才克隆：副本跟手并在越阈帧吸附，原节点不动、松手一张快照', () => {
    const m = mountGraph(abGraph(), { snap: true });
    try {
      down(m, 10, 10); // 先选中 a（票 03 复制起手要求节点已在选区内）
      up(m, 10, 10);
      down(m, 10, 10, { altKey: true });
      expect(m.controller.getSelectionState().gesture.kind).toBe('duplicate-pending');
      expect(m.controller.getState().nodes).toHaveLength(2); // 单击/起手不克隆（复核 P0）
      move(m, 12, 10, { altKey: true }); // 死区内仍不克隆
      expect(m.controller.getState().nodes).toHaveLength(2);
      move(m, 242, 10);
      expect(m.controller.getState().nodes).toHaveLength(3);
      const copy = m.controller.getState().nodes.find((node) => node.id !== 'a' && node.id !== 'b');
      expect(copy).toBeDefined();
      const moved = m.controller.getState().nodes.find((node) => node.id === copy!.id);
      expect(moved).toMatchObject({ x: 240, y: 0 });
      expect(nodeX(m, 'a')).toBe(0);
      expect(guideOf(m, 'vertical')?.style.left).toBe('400px');
      up(m, 242, 10);
      expect(m.controller.undo()).toBe(true);
      expect(m.controller.getState().nodes).toHaveLength(2);
    } finally {
      m.teardown();
    }
  });

  it('Alt 单击（未越阈）只选中：无副本、无参考线、零快照', () => {
    const m = mountGraph(abGraph(), { snap: true });
    try {
      down(m, 10, 10);
      up(m, 10, 10);
      down(m, 10, 10, { altKey: true });
      up(m, 10, 10);
      expect(m.controller.getState().nodes).toHaveLength(2);
      expect(guidesRoot(m)).toBeNull();
      expect(m.controller.canUndo()).toBe(false);
      expect(m.controller.getSelectionState().selected).toEqual(new Set(['a']));
    } finally {
      m.teardown();
    }
  });
});

describe('组/多选包围盒吸附（票 08）', () => {
  it('整组拖动按内容包围盒吸附：组框刚性随动（+240），参考线在 600', () => {
    const m = mountGraph(groupedGraph(), { snap: true });
    try {
      down(m, 180, 10); // 组框留白处（a 与 b 之间）
      move(m, 418, 10); // 原始 dx=238，内容右缘 598 → c 左缘 600 差 2
      expect(nodeX(m, 'a')).toBe(240);
      expect(nodeX(m, 'b')).toBe(440);
      const box = m.target.querySelector('[data-fl-group="g1"]') as HTMLElement | null;
      expect(box?.style.left).toBe(`${-GROUP_PADDING + 240}px`);
      expect(guideOf(m, 'vertical')?.style.left).toBe('600px');
      up(m, 418, 10);
    } finally {
      m.teardown();
    }
  });

  it('多选拖动按选区包围盒吸附：a/b 同步落在 240/440', () => {
    const m = mountGraph(abcGraph(), { snap: true });
    try {
      // Ctrl 点选 a、b（无组：纯多选包围盒）
      down(m, 10, 10, { ctrlKey: true });
      up(m, 10, 10);
      down(m, 210, 10, { ctrlKey: true });
      up(m, 210, 10);
      expect(m.controller.getSelectionState().selected).toEqual(new Set(['a', 'b']));
      down(m, 210, 10);
      move(m, 448, 10); // 原始 dx=238，并集右缘 598 → c 左缘 600 差 2
      expect(nodeX(m, 'a')).toBe(240);
      expect(nodeX(m, 'b')).toBe(440);
      expect(guideOf(m, 'vertical')?.style.left).toBe('600px');
      up(m, 448, 10);
    } finally {
      m.teardown();
    }
  });
});

describe('候选剔除/程序化/只读（票 08）', () => {
  it('候选先按视口剔除：视口外候选不参与吸附（内核不做全图扫描）', () => {
    let graph = createGraph();
    graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
    graph = addNode(graph, { id: 'b', typeId: 'step', x: 400, y: 0, data: {} });
    graph = addNode(graph, { id: 'far', typeId: 'step', x: 2000, y: 0, data: {} });
    const m = mountGraph(graph, { snap: true });
    try {
      m.controller.viewSize.set({ width: 300, height: 200 }); // 可视+overscan 至 x=500
      down(m, 10, 10);
      move(m, 1842, 10); // 原始 dx=1832，右缘 1992 距 far 左缘 2000 差 8
      expect(nodeX(m, 'a')).toBe(1832); // far 被剔除 → 不吸附
      expect(guideOf(m, 'vertical')).toBeNull();
      up(m, 1842, 10);
    } finally {
      m.teardown();
    }
  });

  it('程序化移动不吸附：moveNode 精确落位且无参考线', () => {
    const m = mountGraph(abGraph(), { snap: true });
    try {
      m.controller.moveNode('a', 392, 0);
      flushSync();
      expect(nodeX(m, 'a')).toBe(392);
      expect(guidesRoot(m)).toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('只读姿态：拖动零图写、零参考线、零快照', () => {
    const m = mountGraph(abGraph(), { snap: true, readOnly: true });
    try {
      down(m, 10, 10);
      move(m, 242, 10);
      up(m, 242, 10);
      expect(nodeX(m, 'a')).toBe(0);
      expect(guidesRoot(m)).toBeNull();
      expect(m.controller.canUndo()).toBe(false);
    } finally {
      m.teardown();
    }
  });
});
