import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from './registry';
import type { DefSource } from './geometry';
import type { CanvasEdge, CanvasGraphState, CanvasNode, CanvasSubgraph } from './types';
import {
  TITLE_DATA_KEY,
  addEdge,
  addNode,
  createGraph,
  moveNode,
  moveNodes,
  removeEdge,
  removeNode,
  toggleNodeCollapse,
  updateNodeData,
} from './graph';
import { groupNodes, ungroup } from './group';
import { collapseGroupLayout } from './group-reflow';
import { describeChange } from './describe-change';

/** 派生尺寸源（组几何/去重落位不读词表也能跑——组测试同款空词表）。 */
const src: DefSource = { registry: createNodeRegistry() };

function node(id: string, typeId = 'step', x = 0, y = 0): CanvasNode {
  return { id, typeId, x, y, data: {} };
}

function graphOf(...nodes: CanvasNode[]): CanvasGraphState {
  return nodes.reduce((g, n) => addNode(g, n), createGraph());
}

function edge(id: string, from: string, to: string): CanvasEdge {
  return { id, from: { nodeId: from, portId: 'out' }, to: { nodeId: to, portId: 'in' } };
}

function withSubgraph(name: string, subNodes: CanvasNode[] = [], subEdges: CanvasEdge[] = []) {
  const sub: CanvasSubgraph = {
    id: 's1',
    name,
    inputs: [],
    outputs: [],
    nodes: subNodes,
    edges: subEdges,
    groups: [],
  };
  return { ...createGraph(), subgraphs: [sub] };
}

describe('describeChange 历史 diff 描述（票 05）', () => {
  it('add-nodes：数量+类型 id（去重排序——参数只带可格式化信息）', () => {
    const after = graphOf(node('a', 'step'), node('b', 'out'), node('c', 'step'));
    expect(describeChange(createGraph(), after)).toEqual({
      kind: 'add-nodes',
      count: 3,
      typeIds: ['out', 'step'],
    });
  });

  it('remove-nodes：按删除前的类型 id 计数', () => {
    const before = graphOf(node('a', 'step'), node('b', 'out'));
    expect(describeChange(before, removeNode(before, 'b'))).toEqual({
      kind: 'remove-nodes',
      count: 1,
      typeIds: ['out'],
    });
  });

  it('move：节点坐标变化；整组拖动把组框平移并入同一计数', () => {
    const before = graphOf(node('a'), node('b', 'step', 100, 0));
    expect(describeChange(before, moveNode(before, 'a', 5, 6))).toEqual({
      kind: 'move',
      count: 1,
    });
    const grouped = groupNodes(src, before, 'g1', ['a', 'b']);
    const dragged = moveNodes(grouped, new Set(['a', 'b']), 10, 0);
    expect(describeChange(grouped, dragged)).toEqual({ kind: 'move', count: 3 });
  });

  it('resize：节点宽高变化', () => {
    const before = graphOf(node('a'));
    const after = {
      ...before,
      nodes: before.nodes.map((n) => ({ ...n, width: 220, height: 90 })),
    };
    expect(describeChange(before, after)).toEqual({ kind: 'resize', count: 1 });
  });

  it('connect/disconnect：边增删与同 id 改端点归一为连接变化', () => {
    const base = graphOf(node('a'), node('b'));
    const wired = addEdge(base, edge('e1', 'a', 'b'));
    expect(describeChange(base, wired)).toEqual({ kind: 'connect', count: 1 });
    expect(describeChange(wired, removeEdge(wired, 'e1'))).toEqual({
      kind: 'disconnect',
      count: 1,
    });
    const relinked = graphOf(node('a'), node('b'), node('c'));
    const relinkedWired = addEdge(relinked, edge('e1', 'a', 'c'));
    const movedTarget = {
      ...relinkedWired,
      edges: [{ ...relinkedWired.edges[0]!, to: { nodeId: 'b', portId: 'in' } }],
    };
    expect(describeChange(relinkedWired, movedTarget)).toEqual({ kind: 'connect', count: 1 });
  });

  it('rename：仅自定义标题变化；标题与其它 data 同改归 data', () => {
    const before = graphOf(node('a'));
    const titled = updateNodeData(before, 'a', { [TITLE_DATA_KEY]: '新名' });
    expect(describeChange(before, titled)).toEqual({ kind: 'rename', count: 1 });
    const retitled = updateNodeData(titled, 'a', { [TITLE_DATA_KEY]: '再改' });
    expect(describeChange(titled, retitled)).toEqual({ kind: 'rename', count: 1 });
    const mixedData = updateNodeData(before, 'a', { [TITLE_DATA_KEY]: '新名', v: 1 });
    expect(describeChange(before, mixedData)).toEqual({ kind: 'data', count: 1 });
  });

  it('rename：子图记录改名', () => {
    const before = withSubgraph('旧名');
    const after = {
      ...before,
      subgraphs: before.subgraphs.map((s) => ({ ...s, name: '新名' })),
    };
    expect(describeChange(before, after)).toEqual({ kind: 'rename', count: 1 });
  });

  it('group：成组/解组携带组 id', () => {
    const before = graphOf(node('a'), node('b'));
    const grouped = groupNodes(src, before, 'g1', ['a', 'b']);
    expect(describeChange(before, grouped)).toEqual({
      kind: 'group',
      count: 1,
      groupIds: ['g1'],
    });
    expect(describeChange(grouped, ungroup(grouped, 'g1'))).toEqual({
      kind: 'group',
      count: 1,
      groupIds: ['g1'],
    });
  });

  it('group：删节点引发的成员修剪/组消散不额外计为分组变化', () => {
    const grouped = groupNodes(src, graphOf(node('a'), node('b')), 'g1', ['a', 'b']);
    expect(describeChange(grouped, removeNode(grouped, 'a'))).toEqual({
      kind: 'remove-nodes',
      count: 1,
      typeIds: ['step'],
    });
    const dissolved = removeNodesBoth(grouped);
    expect(describeChange(grouped, dissolved)).toEqual({
      kind: 'remove-nodes',
      count: 2,
      typeIds: ['step'],
    });
  });

  it('collapse：折叠/展开两态与 expanded 参数', () => {
    const before = graphOf(node('a'));
    const collapsed = toggleNodeCollapse(before, 'a');
    expect(describeChange(before, collapsed)).toEqual({
      kind: 'collapse',
      count: 1,
      expanded: false,
    });
    expect(describeChange(collapsed, toggleNodeCollapse(collapsed, 'a'))).toEqual({
      kind: 'collapse',
      count: 1,
      expanded: true,
    });
  });

  it('group collapse：折叠/展开报 collapse——组框压缩不升级为 resize/mixed', () => {
    const grouped = groupNodes(src, graphOf(node('a'), node('b', 'step', 200, 0)), 'g1', [
      'a',
      'b',
    ]);
    const folded = collapseGroupLayout(grouped, 'g1', { source: src }).graph;
    expect(folded.groups[0]?.collapsed).toBe(true);
    expect(describeChange(grouped, folded)).toEqual({
      kind: 'collapse',
      count: 1,
      expanded: false,
    });
    const unfolded = collapseGroupLayout(folded, 'g1', { source: src }).graph;
    expect(unfolded.groups[0]?.collapsed).toBeUndefined();
    expect(describeChange(folded, unfolded)).toEqual({
      kind: 'collapse',
      count: 1,
      expanded: true,
    });
  });

  it('group collapse 让位：位移从属于折叠手势，仍报 collapse（非 mixed move/resize）', () => {
    const grouped = groupNodes(src, graphOf(node('a'), node('b', 'step', 200, 0)), 'g1', [
      'a',
      'b',
    ]);
    const withPeer = addNode(grouped, node('c', 'step', 600, 0));
    const folded = collapseGroupLayout(withPeer, 'g1', { source: src }).graph;
    // 让位真实发生：c 左移到压缩盒外保持原间距（600 → 420）
    expect(folded.nodes.find((n) => n.id === 'c')?.x).toBe(420);
    expect(describeChange(withPeer, folded)).toEqual({
      kind: 'collapse',
      count: 1,
      expanded: false,
    });
  });

  it('data：普通节点 data 浅合并', () => {
    const before = graphOf(node('a'));
    expect(describeChange(before, updateNodeData(before, 'a', { v: 2 }))).toEqual({
      kind: 'data',
      count: 1,
    });
  });

  it('subgraphs 全深度参与比较：子图内移动/连线各自归类', () => {
    const before = withSubgraph('子图', [node('n1', 'inner', 0, 0)], []);
    const moved = {
      ...before,
      subgraphs: before.subgraphs.map((s) => ({
        ...s,
        nodes: s.nodes.map((n) => ({ ...n, x: 40 })),
      })),
    };
    expect(describeChange(before, moved)).toEqual({ kind: 'move', count: 1 });
    const wired = {
      ...before,
      subgraphs: before.subgraphs.map((s) => ({
        ...s,
        nodes: [...s.nodes, node('n2', 'inner')],
        edges: [edge('e2', 'n1', 'n2')],
      })),
    };
    expect(describeChange(before, wired)).toEqual({ kind: 'mixed' });
  });

  it('边中继点移动归 move（视觉路径也是可撤销布局变化）', () => {
    const base = graphOf(node('a'), node('b'));
    const wired = addEdge(base, edge('e1', 'a', 'b'));
    const rerouted = {
      ...wired,
      edges: [{ ...wired.edges[0]!, reroutes: [{ x: 10, y: 20 }] }],
    };
    expect(describeChange(wired, rerouted)).toEqual({ kind: 'move', count: 1 });
  });

  it('多类别同变化 => mixed（结构+布局先例）', () => {
    const before = graphOf(node('a'));
    const added = addNode(before, node('b', 'out'));
    const after = moveNode(added, 'a', 30, 30);
    expect(describeChange(before, after)).toEqual({ kind: 'mixed' });
    const rewritten = updateNodeData(moveNode(before, 'a', 1, 1), 'a', { v: 1 });
    expect(describeChange(before, rewritten)).toEqual({ kind: 'mixed' });
  });

  it('无差异（含结构等价的新引用）=> data 0 哨兵；同输入同输出确定性', () => {
    const before = graphOf(node('a'), node('b'));
    const clone = { ...before, nodes: [...before.nodes] };
    expect(describeChange(before, clone)).toEqual({ kind: 'data', count: 0 });
    expect(describeChange(before, before)).toEqual({ kind: 'data', count: 0 });
    const wired = addEdge(before, edge('e1', 'a', 'b'));
    expect(describeChange(before, wired)).toEqual(describeChange(before, wired));
  });

  function removeNodesBoth(graph: CanvasGraphState): CanvasGraphState {
    return removeNode(removeNode(graph, 'a'), 'b');
  }
});
