/** 组框缩放成员结算（票 12，spec §4.4）：按节点中心判定——中心在框内（含边界）
 * 的未归组节点加入、直接成员中心在框外移出；锁定节点不加入也不移出；他组成员
 * 不被抢占；子图容器内的组只结算同一容器视图内的节点；框与成员籍同值变更。
 * 纯函数无 DOM：本测试只走公共函数面。 */
import { describe, expect, it } from 'vitest';
import type { CanvasGraphState, CanvasSubgraph } from './types';
import { containerViewAt, withContainer } from './subgraph';
import { groupNodes } from './group';
import { collapseGroup } from './group-collapse';
import { resizeGroupToBounds } from './group-resize';
import { createNodeRegistry } from './registry';
import type { NodeRegistry } from './registry';

const registry: NodeRegistry = createNodeRegistry([
  { typeId: 'step', label: '步骤', inputs: [], outputs: [] },
]);
const source = { registry };

/** a(0,0)/b(200,0)/c(600,0)/d(1000,0)：默认 160×48，中心 (80/280/680/1080, 24)。
 * g1{a,b} 框 = (-20,-20,400×88)——右缘 380、下缘 68。 */
function base(): CanvasGraphState {
  return {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      { id: 'c', typeId: 'step', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 'step', x: 1000, y: 0, data: {} },
    ],
    edges: [{ id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } }],
    groups: [],
    subgraphs: [],
  };
}

function grouped(): CanvasGraphState {
  return groupNodes(source, base(), 'g1', ['a', 'b']);
}

function groupOf(graph: CanvasGraphState) {
  return graph.groups.find((g) => g.id === 'g1');
}

describe('resizeGroupToBounds（票 12 成员结算）', () => {
  it('中心在框内的未归组节点加入；直接成员中心在框外移出；框与成员籍同值变更', () => {
    const graph = grouped();
    // 框右扩到 700：c 中心 680 入组；b 中心 280 仍在框内。左缘 100：a 中心 80 出组。
    const next = resizeGroupToBounds(source, graph, {
      groupId: 'g1',
      bounds: { minX: 100, minY: -20, maxX: 700, maxY: 68 },
    });
    const group = groupOf(next);
    expect(group).toMatchObject({ x: 100, y: -20, width: 600, height: 88 });
    expect(group?.memberIds).toEqual(['b', 'c']); // 保留成员原序，加入者按图序追加
    expect(next.nodes).toBe(graph.nodes); // 节点绝对坐标/素材身份原样
    expect(next.edges).toBe(graph.edges); // 连线原样
  });

  it('中心落在边界上算框内（左右边界闭区间）', () => {
    const graph = grouped();
    // 右缘恰在 c 中心 680、左缘恰在 a 中心 80：两者都算内。
    const next = resizeGroupToBounds(source, graph, {
      groupId: 'g1',
      bounds: { minX: 80, minY: 24, maxX: 680, maxY: 24 },
    });
    expect(groupOf(next)?.memberIds).toEqual(['a', 'b', 'c']);
  });

  it('锁定节点不加入也不移出（编号集与谓词两形同判）', () => {
    const baseGraph = grouped();
    const graph = {
      ...baseGraph,
      nodes: baseGraph.nodes.map((n) => (n.id === 'c' ? { ...n, data: { locked: true } } : n)),
    };
    const locks = {
      predicate: (node: { data: Record<string, unknown> }) => node.data.locked === true,
    };
    const next = resizeGroupToBounds(source, graph, {
      groupId: 'g1',
      bounds: { minX: -20, minY: -20, maxX: 700, maxY: 68 },
      locks: { ...locks, ids: new Set(['b']) },
    });
    // c 谓词锁定不入组；b 编号集锁定——即便框缩到 b 中心之外也保留。
    const shrunk = resizeGroupToBounds(source, next, {
      groupId: 'g1',
      bounds: { minX: -20, minY: -20, maxX: 200, maxY: 68 },
      locks: { ids: new Set(['b']) },
    });
    expect(groupOf(next)?.memberIds).toEqual(['a', 'b']);
    expect(groupOf(shrunk)?.memberIds).toEqual(['a', 'b']);
  });

  it('他组成员不被抢占（框覆盖他也不改其归属）', () => {
    const graph = groupNodes(source, grouped(), 'g2', ['c']);
    const next = resizeGroupToBounds(source, graph, {
      groupId: 'g1',
      bounds: { minX: -20, minY: -20, maxX: 800, maxY: 68 },
    });
    expect(groupOf(next)?.memberIds).toEqual(['a', 'b']);
    expect(next.groups.find((g) => g.id === 'g2')?.memberIds).toEqual(['c']);
  });

  it('子图容器内的组只结算同一容器视图内的节点（根节点不被跨容器抢占）', () => {
    const innerGraph = grouped();
    const inner: CanvasSubgraph = {
      id: 'sub',
      name: '子图',
      inputs: [],
      outputs: [],
      nodes: innerGraph.nodes,
      edges: innerGraph.edges,
      groups: innerGraph.groups,
    };
    const root: CanvasGraphState = {
      nodes: [
        { id: 'sub', typeId: 'subgraph', x: 0, y: 0, data: {} },
        { id: 'r1', typeId: 'step', x: 600, y: 0, data: {} },
      ],
      edges: [],
      groups: [],
      subgraphs: [inner],
    };
    const view = containerViewAt(root, ['sub']);
    const next = resizeGroupToBounds(source, view, {
      groupId: 'g1',
      bounds: { minX: -20, minY: -20, maxX: 800, maxY: 68 },
    });
    expect(groupOf(next)?.memberIds).toEqual(['a', 'b', 'c']);
    const written = withContainer(root, ['sub'], next);
    expect(written.groups).toEqual([]);
    expect(written.nodes.find((n) => n.id === 'r1')?.id).toBe('r1');
    expect(written.subgraphs[0]?.groups[0]?.memberIds).toEqual(['a', 'b', 'c']);
  });

  it('未知组/折叠组/非法 bounds/无变化返回同引用（门面零快照）', () => {
    const graph = grouped();
    expect(
      resizeGroupToBounds(source, graph, {
        groupId: 'nope',
        bounds: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
      }),
    ).toBe(graph);
    expect(
      resizeGroupToBounds(source, graph, {
        groupId: 'g1',
        bounds: { minX: Number.NaN, minY: 0, maxX: 10, maxY: 10 },
      }),
    ).toBe(graph);
    // 原框原样：同引用。
    expect(
      resizeGroupToBounds(source, graph, {
        groupId: 'g1',
        bounds: { minX: -20, minY: -20, maxX: 380, maxY: 68 },
      }),
    ).toBe(graph);
    const collapsed = collapseGroup(graph, 'g1');
    expect(
      resizeGroupToBounds(source, collapsed, {
        groupId: 'g1',
        bounds: { minX: -20, minY: -20, maxX: 800, maxY: 68 },
      }),
    ).toBe(collapsed);
  });

  it('bounds 反向（max<min）规范化为正矩形', () => {
    const next = resizeGroupToBounds(source, grouped(), {
      groupId: 'g1',
      bounds: { minX: 300, minY: 68, maxX: 100, maxY: -20 },
    });
    expect(groupOf(next)).toMatchObject({ x: 100, y: -20, width: 200, height: 88 });
  });
});
