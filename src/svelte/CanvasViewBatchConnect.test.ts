// @vitest-environment jsdom
// CanvasView 多选批量连线挂载缝（票 16，spec §4.13）：≥2 普通节点选中出连接柄
// （保留型不计）、拖到目标节点/端口逐源建边、跳过不兼容源经 onBatchConnect 回调
// 报数、选区不变；拖到空白回落既有搜索落位单连路径；只读不出柄；柄不破坏节点
// 拖动/框选；一次手势一张快照。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import {
  addNode,
  createGraph,
  type BatchConnectResult,
  type CanvasGraphState,
} from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([
  {
    typeId: 'src',
    label: '源',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
  { typeId: 'sink', label: '汇', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
  {
    typeId: 'sink2',
    label: '双汇',
    inputs: [
      { portId: 'a', label: 'A' },
      { portId: 'b', label: 'B' },
    ],
    outputs: [],
  },
  { typeId: 'no-out', label: '无出口', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
]);

/** s1/s2/s3 源（120×60，出口 x=130；行心 y=+34）、t 单口汇、m 双口汇、n 无出口、
 * r1/r2 保留型占位（不参与柄的普通节点计数）。 */
function demoGraph(): CanvasGraphState {
  let graph = createGraph();
  const add = (id: string, typeId: string, x: number, y: number) => {
    graph = addNode(graph, { id, typeId, x, y, width: 120, height: 60, data: {} });
  };
  add('s1', 'src', 10, 10);
  add('s2', 'src', 10, 140);
  add('s3', 'src', 10, 270);
  add('t', 'sink', 400, 10);
  add('m', 'sink2', 400, 200);
  add('n', 'no-out', 400, 360);
  add('r1', 'fl:subgraph', 10, 420);
  add('r2', 'fl:subgraph', 160, 420);
  return graph;
}

interface Mounted {
  controller: ReturnType<typeof createCanvasController>;
  target: HTMLElement;
  canvas: HTMLElement;
  calls: BatchConnectResult[];
  teardown: () => void;
}

function mountBatchCanvas(options: { readOnly?: boolean } = {}): Mounted {
  const controller = createCanvasController({ registry, initialGraph: demoGraph() });
  const calls: BatchConnectResult[] = [];
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, {
    target,
    props: {
      controller,
      readOnly: options.readOnly === true,
      onBatchConnect: (result) => calls.push(result),
    },
  });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    calls,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 派发指针事件（jsdom 无 PointerEvent 构造器；管线只读 clientX/Y/button/修饰键）。 */
function firePointer(el: HTMLElement, type: string, init: MouseEventInit): boolean {
  return el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

const CENTERS: Readonly<Record<string, readonly [number, number]>> = {
  s1: [70, 40],
  s2: [70, 170],
  s3: [70, 300],
  n: [460, 390],
  r1: [70, 450],
  r2: [220, 450],
};

/** 点空白清选区（缺省 plain 拖=平移候选，≤死区松开=点空白清场）。 */
function clearSelection(f: Mounted): void {
  firePointer(f.canvas, 'pointerdown', { button: 0, clientX: 700, clientY: 600 });
  firePointer(f.canvas, 'pointerup', { clientX: 700, clientY: 600 });
  flushSync();
}

/** 点选首个、Shift 增选其余（屏幕=图坐标：jsdom rect 全零、视口单位缩放）。 */
function select(f: Mounted, ids: readonly string[]): void {
  ids.forEach((id, index) => {
    const [x, y] = CENTERS[id]!;
    const shiftKey = index > 0;
    firePointer(f.canvas, 'pointerdown', { button: 0, clientX: x, clientY: y, shiftKey });
    firePointer(f.canvas, 'pointerup', { clientX: x, clientY: y });
    flushSync();
  });
}

/** Shift 增选单个节点（点选语义=切换，故仅用于当前未选中的 id）。 */
function addToSelection(f: Mounted, id: string): void {
  const [x, y] = CENTERS[id]!;
  firePointer(f.canvas, 'pointerdown', { button: 0, clientX: x, clientY: y, shiftKey: true });
  firePointer(f.canvas, 'pointerup', { clientX: x, clientY: y });
  flushSync();
}

function handleOf(f: Mounted): HTMLElement | null {
  return f.target.querySelector('[data-fl-batch-connect-handle]');
}

/** 从连接柄拖到屏幕点：按下柄→移动→松开（三段都落在柄上——指针捕获容错路径）。 */
function dragHandle(f: Mounted, toX: number, toY: number): void {
  const handle = handleOf(f)!;
  const from = { x: parseFloat(handle.style.left), y: parseFloat(handle.style.top) };
  firePointer(handle, 'pointerdown', { button: 0, clientX: from.x, clientY: from.y });
  flushSync();
  firePointer(handle, 'pointermove', { clientX: toX, clientY: toY });
  flushSync();
  firePointer(handle, 'pointerup', { clientX: toX, clientY: toY });
  flushSync();
}

describe('CanvasView 多选批量连线·连接柄（票 16）', () => {
  it('≥2 个普通节点选中才出柄；单个/保留型不计数；只读不出柄', () => {
    const f = mountBatchCanvas();
    try {
      expect(handleOf(f)).toBeNull();
      select(f, ['s1']);
      expect(handleOf(f)).toBeNull();
      select(f, ['s1', 's2']);
      const handle = handleOf(f)!;
      expect(handle).not.toBeNull();
      // 包围盒右边中点：x=[10,130]、y=[10,200] → (130,105)
      expect(handle.style.left).toBe('130px');
      expect(handle.style.top).toBe('105px');
      // 保留型节点不计入普通节点数：两个占位仍不出柄
      clearSelection(f);
      select(f, ['r1']);
      addToSelection(f, 'r2');
      expect(handleOf(f)).toBeNull();
      clearSelection(f);
      select(f, ['r1']);
      addToSelection(f, 's1'); // 1 普通 + 1 保留：仍不足 2 普通
      expect(handleOf(f)).toBeNull();
      addToSelection(f, 's2'); // 2 普通 + 1 保留：出柄
      expect(handleOf(f)).not.toBeNull();
      f.controller.setReadOnly(true);
      flushSync();
      expect(handleOf(f)).toBeNull();
      f.controller.setReadOnly(false);
      flushSync();
      expect(handleOf(f)).not.toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('拖到目标端口：逐源建边、预览跟随、恰一张快照 undo 全撤、选区不变', () => {
    const f = mountBatchCanvas();
    try {
      select(f, ['s1', 's2']);
      const selected = [...f.controller.getSelectionState().selected].sort();
      const handle = handleOf(f)!;
      firePointer(handle, 'pointerdown', { button: 0, clientX: 130, clientY: 105 });
      flushSync();
      firePointer(handle, 'pointermove', { clientX: 400, clientY: 254 });
      flushSync();
      const preview = f.target.querySelector('[data-fl-batch-connect-preview]') as SVGPathElement;
      expect(preview).not.toBeNull();
      expect(preview.getAttribute('d')).toBe('M 130 105 C 265 105, 265 254, 400 254');
      expect(preview.getAttribute('data-fl-batch-connect-valid')).toBe('true');
      firePointer(handle, 'pointerup', { clientX: 400, clientY: 254 });
      flushSync();
      expect(handleOf(f)).not.toBeNull(); // 松手后柄回常态（选区未变）
      expect(f.target.querySelector('[data-fl-batch-connect-preview]')).toBeNull();
      const edges = f.controller.getState().edges;
      expect(edges).toHaveLength(2);
      expect(edges.map((e) => [e.from.nodeId, e.to.nodeId, e.to.portId])).toEqual([
        ['s1', 'm', 'b'],
        ['s2', 'm', 'b'],
      ]);
      expect([...f.controller.getSelectionState().selected].sort()).toEqual(selected);
      expect(f.controller.canUndo()).toBe(true);
      expect(f.controller.undo()).toBe(true);
      expect(f.controller.getState().edges).toHaveLength(0);
    } finally {
      f.teardown();
    }
  });

  it('拖到目标节点体：回调报 created/skipped，跳过不兼容源，仍只落一张快照', () => {
    const f = mountBatchCanvas();
    try {
      select(f, ['s1', 'n']); // n 无输出口 → skipped
      dragHandle(f, 460, 40); // t 节点体中心
      expect(f.calls).toHaveLength(1);
      expect(f.calls[0]).toMatchObject({ created: 1, skipped: 1 });
      expect(f.calls[0]!.graph).toBe(f.controller.getState()); // 载荷=已落账容器视图
      expect(f.calls[0]!.graph.edges).toHaveLength(1);
      expect(f.controller.getState().edges).toHaveLength(1);
      expect(f.controller.getState().edges[0]!.from.nodeId).toBe('s1');
      expect(f.controller.undo()).toBe(true);
      expect(f.controller.getState().edges).toHaveLength(0);
    } finally {
      f.teardown();
    }
  });

  it('拖到空白：回落既有搜索落位单连路径（不批量落位、零快照直到确认）', () => {
    const f = mountBatchCanvas();
    try {
      select(f, ['s1', 's2']);
      dragHandle(f, 700, 600);
      expect(f.target.querySelector('[data-fl-search]')).not.toBeNull();
      expect(f.controller.getState().edges).toHaveLength(0);
      expect(f.controller.canUndo()).toBe(false);
      expect(f.calls).toHaveLength(0); // 空白路不触发批量回调
      (f.target.querySelector('[data-fl-search-item="sink"]') as HTMLButtonElement).click();
      flushSync();
      expect(f.controller.getState().edges).toHaveLength(1); // 单连一条（v1 不做空白批量）
      expect(f.controller.getState().edges[0]!.from.nodeId).toBe('s1');
      expect(f.controller.undo()).toBe(true); // 落点+单连一张快照
    } finally {
      f.teardown();
    }
  });

  it('柄不抢画布手势：柄在时节点拖动照常（拖动中柄隐藏）', () => {
    const f = mountBatchCanvas();
    try {
      select(f, ['s1', 's2']);
      expect(handleOf(f)).not.toBeNull();
      firePointer(f.canvas, 'pointerdown', { button: 0, clientX: 70, clientY: 40 });
      firePointer(f.canvas, 'pointermove', { clientX: 100, clientY: 70 });
      flushSync();
      expect(handleOf(f)).toBeNull(); // 拖动中让位
      firePointer(f.canvas, 'pointerup', { clientX: 100, clientY: 70 });
      flushSync();
      expect(handleOf(f)).not.toBeNull();
      expect(f.controller.getState().nodes.find((n) => n.id === 's1')).toMatchObject({
        x: 40,
        y: 40,
      });
      expect(f.controller.undo()).toBe(true); // 一次拖动一张快照
    } finally {
      f.teardown();
    }
  });

  it('柄不抢画布手势：空白框选照常（框选后按新选区显隐）', () => {
    const f = mountBatchCanvas();
    try {
      select(f, ['s1', 's2']);
      // 缺省 plain 空白拖=平移；Ctrl+拖=替换框选（input 缺省 boxModifier）
      firePointer(f.canvas, 'pointerdown', {
        button: 0,
        clientX: 200,
        clientY: 250,
        ctrlKey: true,
      });
      firePointer(f.canvas, 'pointermove', { clientX: 0, clientY: 350 });
      firePointer(f.canvas, 'pointerup', { clientX: 0, clientY: 350 });
      flushSync();
      expect(f.controller.getSelectedNodes().map((n) => n.id)).toEqual(['s3']);
      expect(handleOf(f)).toBeNull(); // 单节点不出柄
    } finally {
      f.teardown();
    }
  });

  it('柄不抢画布手势：边选中照常（边路径点击穿过柄层）', () => {
    const f = mountBatchCanvas();
    try {
      f.controller.addEdge({
        id: 'e1',
        from: { nodeId: 's3', portId: 'out' },
        to: { nodeId: 't', portId: 'in' },
      });
      flushSync();
      select(f, ['s1', 's2']);
      expect(handleOf(f)).not.toBeNull();
      // s3.out(130,304)→t.in(400,44) 贝塞尔中点 (265,174)：路径命中半径内
      firePointer(f.canvas, 'pointerdown', { button: 0, clientX: 265, clientY: 174 });
      firePointer(f.canvas, 'pointerup', { clientX: 265, clientY: 174 });
      flushSync();
      expect(f.controller.getSelectedEdges().map((e) => e.id)).toEqual(['e1']);
      expect(handleOf(f)).toBeNull(); // 节点选区被边选中替换，柄隐
    } finally {
      f.teardown();
    }
  });

  it('只读：柄不出现、拖动不建边', () => {
    const f = mountBatchCanvas({ readOnly: true });
    try {
      select(f, ['s1', 's2']);
      expect(handleOf(f)).toBeNull();
      expect(f.controller.getState().edges).toHaveLength(0);
      expect(f.controller.canUndo()).toBe(false);
    } finally {
      f.teardown();
    }
  });
});
