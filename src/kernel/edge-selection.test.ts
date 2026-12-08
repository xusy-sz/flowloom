// kernel 边选中（票 13）：点边替换选中/Ctrl·Shift 增减选/共存/点空白·Esc 清边/
// 框选仍只选节点/Delete 同删节点与边一张 commit/锁面冻结边过滤/修剪与投影——
// 喂抽象输入事件序列，断言状态迁移、图效果与 commit 信号（选区机测试同款缝）。
import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from './graph';
import { initialSelectionMachineState, pruneSelection, reduceSelectionEvent } from './selection';
import type { SelectionMachineState } from './selection';
import { deleteSelectionObjects, selectedEdges } from './edge-selection';
import { createNodeRegistry } from './registry';
import { resolveNodeLocks } from './locks';
import type { CanvasGraphState, CanvasViewport, KernelInputEvent, ModifierKey } from './types';

const noMod: ModifierKey[] = [];
const ctrl: ModifierKey[] = ['ctrl'];
const shift: ModifierKey[] = ['shift'];
const v0: CanvasViewport = { scale: 1, offsetX: 0, offsetY: 0 };
/** 端口行心锚定需要词表端口存在：注册 t(in,out)，边锚点=(160,34)/(200,34) 等。 */
const registry = createNodeRegistry([
  {
    typeId: 't',
    label: 'T',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** a(0,0)/b(200,0)/c(400,0)/d(0,200)：默认 160×48，端口行心 y=34。
 * e1=a→b 中点 (180,34)、e2=b→c 中点 (380,34)。 */
function demoGraph(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  g = addNode(g, { id: 'c', typeId: 't', x: 400, y: 0, data: {} });
  g = addNode(g, { id: 'd', typeId: 't', x: 0, y: 200, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return addEdge(g, {
    id: 'e2',
    from: { nodeId: 'b', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
  });
}

/** a 中心 (80,24)；b 中心 (280,24)。 */
const onA: KernelInputEvent = { type: 'pointer-down', x: 80, y: 24, button: 0, modifiers: noMod };
const onEdge = (x: number, y: number, modifiers: ModifierKey[] = noMod): KernelInputEvent => ({
  type: 'pointer-down',
  x,
  y,
  button: 0,
  modifiers,
});
const onEmpty = (x: number, y: number, modifiers: ModifierKey[] = noMod): KernelInputEvent => ({
  type: 'pointer-down',
  x,
  y,
  button: 0,
  modifiers,
});
const move = (x: number, y: number): KernelInputEvent => ({
  type: 'pointer-move',
  x,
  y,
  modifiers: noMod,
});
const up: KernelInputEvent = { type: 'pointer-up', x: 0, y: 0, modifiers: noMod };
const del: KernelInputEvent = { type: 'key-down', key: 'Delete', modifiers: noMod };
const esc: KernelInputEvent = { type: 'key-down', key: 'Escape', modifiers: noMod };

/** 便捷喂法：顺序派发，返回终态、最终图与 commit 信号计数。 */
function feed(
  events: KernelInputEvent[],
  graph = demoGraph(),
  state?: SelectionMachineState,
  locks?: ReturnType<typeof resolveNodeLocks>,
) {
  let s = state ?? initialSelectionMachineState();
  let g = graph;
  let commits = 0;
  for (const event of events) {
    const r = reduceSelectionEvent(s, { graph: g, viewport: v0, registry, locks }, event);
    s = r.state;
    if (r.commit) commits += 1;
    g = r.graph;
  }
  return { state: s, graph: g, commits };
}

const edgeIds = (s: SelectionMachineState) => [...(s.edges ?? [])];

describe('边点选（票 13）', () => {
  it('点边=替换选中：节点清空、边入集、零图变零 commit（选中是交互态不是图写）', () => {
    const graph = demoGraph();
    const r = feed([onEdge(180, 34), up], graph);
    expect(r.state.selected).toEqual(new Set());
    expect(edgeIds(r.state)).toEqual(['e1']);
    expect(r.state.gesture.kind).toBe('idle');
    expect(r.graph).toBe(graph); // 图同引用：选中不改图
    expect(r.commits).toBe(0);
  });

  it('点边后拖动不移动节点（边选中不起拖动）', () => {
    const graph = demoGraph();
    const r = feed([onEdge(180, 34), move(240, 90), up], graph);
    expect(r.graph).toBe(graph);
    expect(edgeIds(r.state)).toEqual(['e1']);
  });

  it('Ctrl/Shift 点边=增减选且保留节点选区（共存）；再点减选', () => {
    const added = feed([onA, up, onEdge(180, 34, ctrl), up]);
    expect(added.state.selected).toEqual(new Set(['a']));
    expect(edgeIds(added.state)).toEqual(['e1']);
    const shifted = feed([onA, up, onEdge(180, 34, shift), up]);
    expect(shifted.state.selected).toEqual(new Set(['a']));
    expect(edgeIds(shifted.state)).toEqual(['e1']);
    const removed = feed([onA, up, onEdge(180, 34, ctrl), up, onEdge(180, 34, ctrl), up]);
    expect(removed.state.selected).toEqual(new Set(['a']));
    expect(edgeIds(removed.state)).toEqual([]);
  });

  it('点节点遵循既有替换语义并清边；普通点空白/Esc 同时清节点与边', () => {
    const node = feed([onEdge(180, 34), up, onA, up]);
    expect(node.state.selected).toEqual(new Set(['a']));
    expect(edgeIds(node.state)).toEqual([]);
    const empty = feed([onA, up, onEdge(180, 34, ctrl), up, onEmpty(500, 300), up]);
    expect(empty.state.selected).toEqual(new Set());
    expect(edgeIds(empty.state)).toEqual([]);
    const escaped = feed([onA, up, onEdge(180, 34, ctrl), up, esc]);
    expect(escaped.state.selected).toEqual(new Set());
    expect(edgeIds(escaped.state)).toEqual([]);
  });

  it('端点端口不可解析的中心回退边同样可选（spec §4.5：点边=选中）', () => {
    const graph = demoGraph();
    const empty = createNodeRegistry();
    const r = reduceSelectionEvent(
      initialSelectionMachineState(),
      { graph, viewport: v0, registry: empty },
      onEdge(180, 24), // 回退锚点 a 中心(80,24)→b 中心(280,24) 的中段
    );
    // 复核 P0：旧「回退边不可选」使点边落框选；现按 spec §4.5 选中边（替换语义）。
    expect(r.state.edges).toEqual(new Set(['e1']));
    expect(r.state.gesture.kind).toBe('idle');
  });

  it('节点命中先于边路径：回退边穿过节点体时点节点仍选节点（空白带不误吞）', () => {
    const graph = demoGraph();
    const empty = createNodeRegistry();
    const r = reduceSelectionEvent(
      initialSelectionMachineState(),
      { graph, viewport: v0, registry: empty },
      onA, // 回退路径 a 中心→b 中心 从节点体内部起画；节点体命中优先
    );
    expect(r.state.selected).toEqual(new Set(['a']));
    expect(r.state.edges?.size ?? 0).toBe(0);
    expect(r.state.gesture.kind).toBe('drag');
  });
  it('框选仍只选节点：普通框选清边；Ctrl 框选保留边并并集节点', () => {
    const plain = feed([onEdge(180, 34), up, onEmpty(180, 24), move(320, 60), up]);
    expect(plain.state.selected).toEqual(new Set(['b']));
    expect(edgeIds(plain.state)).toEqual([]);
    const additive = feed([onEdge(180, 34), up, onEmpty(180, 24, ctrl), move(320, 60), up]);
    expect(additive.state.selected).toEqual(new Set(['b']));
    expect(edgeIds(additive.state)).toEqual(['e1']);
  });
});

describe('Delete 同删节点与边（票 13）', () => {
  it('混合选区=节点与边同一张 commit；范围外边保留', () => {
    const pre = feed([onA, up, onEdge(380, 34, ctrl), up]);
    const r = reduceSelectionEvent(pre.state, { graph: pre.graph, viewport: v0, registry }, del);
    expect(r.commit).toBe(true);
    expect(r.graph.nodes.map((n) => n.id)).toEqual(['b', 'c', 'd']);
    expect(r.graph.edges.map((e) => e.id)).toEqual([]); // e1 随 a 级联、e2 显式删
    expect(r.state.selected).toEqual(new Set());
    expect(edgeIds(r.state)).toEqual([]);
  });

  it('只选边=只删边、节点不动；空选区 no-op', () => {
    const r = feed([onEdge(180, 34), up, del]);
    expect(r.commits).toBe(1);
    expect(r.graph.nodes).toHaveLength(4);
    expect(r.graph.edges.map((e) => e.id)).toEqual(['e2']);
    expect(edgeIds(r.state)).toEqual([]);
    const untouched = demoGraph();
    const idle = feed([del], untouched);
    expect(idle.commits).toBe(0);
    expect(idle.graph).toBe(untouched);
  });
});

describe('Delete 锁面（票 13 复用票 36 单源）', () => {
  /** l(0,0) 锁；f(200,0)/g(400,0)/h(600,0)；e1=l→f 冻结、e2=g→h 自由。 */
  function lockGraph(): CanvasGraphState {
    let g = createGraph();
    g = addNode(g, { id: 'l', typeId: 't', x: 0, y: 0, data: {} });
    g = addNode(g, { id: 'f', typeId: 't', x: 200, y: 0, data: {} });
    g = addNode(g, { id: 'g', typeId: 't', x: 400, y: 0, data: {} });
    g = addNode(g, { id: 'h', typeId: 't', x: 600, y: 0, data: {} });
    g = addEdge(g, {
      id: 'e1',
      from: { nodeId: 'l', portId: 'out' },
      to: { nodeId: 'f', portId: 'in' },
    });
    return addEdge(g, {
      id: 'e2',
      from: { nodeId: 'g', portId: 'out' },
      to: { nodeId: 'h', portId: 'in' },
    });
  }
  const locks = resolveNodeLocks({ ids: ['l'] });
  const withEdges = (selected: string[], edges: string[]): SelectionMachineState => ({
    selected: new Set(selected),
    edges: new Set(edges),
    gesture: { kind: 'idle' },
  });

  it('冻结边整条保全：只选冻结边=整单 no-op 零 commit', () => {
    const graph = lockGraph();
    const r = reduceSelectionEvent(
      withEdges([], ['e1']),
      { graph, viewport: v0, registry, locks },
      del,
    );
    expect(r.graph).toBe(graph);
    expect(r.commit).toBe(false);
    expect(edgeIds(r.state)).toEqual(['e1']);
  });

  it('混合选区：自由边删除、冻结边与其可编辑端保全；存活者保选', () => {
    const r = feed([], lockGraph(), withEdges(['f'], ['e1', 'e2']), locks);
    const delResult = reduceSelectionEvent(
      r.state,
      { graph: r.graph, viewport: v0, registry, locks },
      del,
    );
    expect(delResult.commit).toBe(true);
    expect(delResult.graph.nodes.map((n) => n.id)).toEqual(['l', 'f', 'g', 'h']);
    expect(delResult.graph.edges.map((e) => e.id)).toEqual(['e1']);
    expect(delResult.state.selected).toEqual(new Set(['f']));
    expect(edgeIds(delResult.state)).toEqual(['e1']);
  });
});

describe('修剪与投影（票 13）', () => {
  it('pruneSelection 同时剔除消失的边；无死 id 同引用', () => {
    const state: SelectionMachineState = {
      selected: new Set(['a']),
      edges: new Set(['e1', 'ghost']),
      gesture: { kind: 'idle' },
    };
    const pruned = pruneSelection(state, demoGraph());
    expect(pruned.selected).toEqual(new Set(['a']));
    expect(edgeIds(pruned)).toEqual(['e1']);
    expect(pruneSelection(pruned, demoGraph())).toBe(pruned);
  });

  it('selectedEdges：图序保形、对象同引用、空集空数组', () => {
    const graph = demoGraph();
    const picked = selectedEdges(graph, new Set(['e2', 'e1']));
    expect(picked.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(picked[0]).toBe(graph.edges[0]);
    expect(selectedEdges(graph, new Set())).toEqual([]);
  });

  it('deleteSelectionObjects：空集/陈旧 id no-op（undefined）；节点边同删一张图', () => {
    const graph = demoGraph();
    expect(deleteSelectionObjects(undefined, graph, new Set(), new Set())).toBeUndefined();
    expect(deleteSelectionObjects(undefined, graph, new Set(), new Set(['ghost']))).toBeUndefined();
    const mixed = deleteSelectionObjects(undefined, graph, new Set(['a']), new Set(['e2']));
    expect(mixed?.graph.nodes.map((n) => n.id)).toEqual(['b', 'c', 'd']);
    expect(mixed?.graph.edges).toEqual([]);
    expect([...(mixed?.selected ?? [])]).toEqual([]);
    expect([...(mixed?.edges ?? [])]).toEqual([]);
  });
});
