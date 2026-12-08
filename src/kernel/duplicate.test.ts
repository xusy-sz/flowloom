// kernel 选区复制纯函数（票 03）：选中节点/内部边/完整组的复制、id 重映射、
// 偏移与外部边排除——node 环境直测（kernel API 缝）。
import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from './graph';
import { duplicateSelection, type DuplicateIdAllocator } from './duplicate';
import type { CanvasGraphState } from './types';

/** 三节点两连边两组：a(0,0)/b(200,50)/c(400,100)；e1=a→b（选中集内）、
 * e2=b→c（c 在集外）；g1=[a,b] 完整、g2=[c] 不完整。 */
function demoGraph(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: { v: 1 } });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 50, data: {} });
  g = addNode(g, { id: 'c', typeId: 't', x: 400, y: 100, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  g = addEdge(g, {
    id: 'e2',
    from: { nodeId: 'b', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
  });
  return {
    ...g,
    groups: [
      { id: 'g1', memberIds: ['a', 'b'], x: -20, y: -20, width: 400, height: 120 },
      { id: 'g2', memberIds: ['c'], x: 380, y: 80, width: 200, height: 80 },
    ],
  };
}

/** 确定性分配桩：dn1/de1/dg1 起递增（与既有 id 不撞——kernel 信任分配器契约）。 */
function stubAllocator(): DuplicateIdAllocator {
  let n = 0;
  let e = 0;
  let g = 0;
  return {
    nodeId: () => `dn${(n += 1)}`,
    edgeId: () => `de${(e += 1)}`,
    groupId: () => `dg${(g += 1)}`,
  };
}

describe('duplicateSelection（选中集复制——票 03）', () => {
  it('选中节点复制：新 id、按 offset 平移、原节点与 data 引用不变', () => {
    const graph = demoGraph();
    const result = duplicateSelection(graph, new Set(['a', 'b']), {
      offset: { x: 20, y: 30 },
      alloc: stubAllocator(),
    });
    expect(result.newIds).toEqual(new Set(['dn1', 'dn2']));
    expect(result.graph.nodes).toHaveLength(5);
    expect(result.graph.nodes.slice(0, 3)).toEqual(graph.nodes); // 原节点原样
    const [copyA, copyB] = result.graph.nodes.slice(3);
    expect(copyA).toMatchObject({ id: 'dn1', typeId: 't', x: 20, y: 30 });
    expect(copyB).toMatchObject({ id: 'dn2', typeId: 't', x: 220, y: 80 });
    expect(copyA?.data).toBe(graph.nodes[0]?.data); // 与剪贴板同口径：载荷层不深拷
  });

  it('只复制两端都在选中的内部边；外部边（对端在集外）不带入', () => {
    const graph = demoGraph();
    const result = duplicateSelection(graph, new Set(['a', 'b']), {
      offset: { x: 20, y: 30 },
      alloc: stubAllocator(),
    });
    const copied = result.graph.edges.filter((e) => e.id.startsWith('de'));
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatchObject({
      from: { nodeId: 'dn1', portId: 'out' },
      to: { nodeId: 'dn2', portId: 'in' },
    });
    // e2 对端 c 未选中——副本图里没有 b'→c 或 b'→c' 任何变体
    expect(result.graph.edges).toHaveLength(3);
  });

  it('完整选中的组随复制：新组 id、成员重映射、组框按 offset 平移；不完整组不复制', () => {
    const graph = demoGraph();
    const result = duplicateSelection(graph, new Set(['a', 'b']), {
      offset: { x: 20, y: 30 },
      alloc: stubAllocator(),
    });
    const copied = result.graph.groups.filter((g) => g.id.startsWith('dg'));
    expect(copied).toEqual([
      {
        id: 'dg1',
        memberIds: ['dn1', 'dn2'],
        x: 0,
        y: 10,
        width: 400,
        height: 120,
      },
    ]);
    expect(result.graph.groups.slice(0, 2)).toEqual(graph.groups); // 原组原样
  });

  it('只选部分组员：节点照复制，组不复制（组框不悬空）', () => {
    const graph = demoGraph();
    const result = duplicateSelection(graph, new Set(['a']), {
      offset: { x: 20, y: 30 },
      alloc: stubAllocator(),
    });
    expect(result.newIds).toEqual(new Set(['dn1']));
    expect(result.graph.groups).toEqual(graph.groups);
  });

  it('空选区/全是不存在 id：同图引用 no-op，空新集（不调分配器）', () => {
    const graph = demoGraph();
    const alloc = stubAllocator();
    for (const selected of [new Set<string>(), new Set(['missing'])]) {
      const result = duplicateSelection(graph, selected, { alloc });
      expect(result.graph).toBe(graph);
      expect(result.newIds.size).toBe(0);
    }
  });
});
