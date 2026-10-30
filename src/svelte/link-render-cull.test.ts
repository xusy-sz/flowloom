// link-render 剔除接线（票 15，吃 09 §2/§3/§6）：粗筛先于锚点与路径串——候选边
// 才算 waypoints/d 串、跨线桥只吃可见边、端口点只给可见节点、中继点跟边可见性、
// gesture/pinned 边恒在。node 环境直测（DOM 挂载缝归 CanvasView 测试）。
import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../kernel/index';
import type { Bounds, CanvasEdge, CanvasNode, Rect } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { initialLinkMachineState } from '../kernel/link';
import { linkRenderModel } from './link-render';
import type { LinkRenderExtras } from './link-render';

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

const idle = initialLinkMachineState().gesture;

function node(id: string, x: number, y: number): CanvasNode {
  return { id, typeId: 'step', x, y, data: {} };
}

function edge(id: string, from: string, to: string, reroutes?: CanvasEdge['reroutes']): CanvasEdge {
  return {
    id,
    from: { nodeId: from, portId: 'out' },
    to: { nodeId: to, portId: 'in' },
    ...(reroutes === undefined ? {} : { reroutes }),
  };
}

function graph(nodes: readonly CanvasNode[], edges: readonly CanvasEdge[]) {
  let g = createGraph();
  for (const n of nodes) g = addNode(g, n);
  for (const e of edges) g = addEdge(g, e);
  return g;
}

/** 节点矩形表（160×68，与 registry 的派生尺寸一致）。 */
function rectsOf(nodes: readonly CanvasNode[]): Map<string, Rect> {
  return new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y, width: 160, height: 68 }]));
}

const viewportRect: Bounds = { minX: 0, minY: 0, maxX: 400, maxY: 400 };

function cullOf(
  nodes: readonly CanvasNode[],
  extra: Partial<NonNullable<LinkRenderExtras['cull']>> = {},
): NonNullable<LinkRenderExtras['cull']> {
  return { rect: viewportRect, scale: 1, nodeRects: rectsOf(nodes), ...extra };
}

/** 宽度读取即炸的节点（几何访问探针）：被剔除时粗筛/端口点/类型索引都不得碰它。 */
function explodingNode(id: string, x: number, y: number): CanvasNode {
  return {
    id,
    typeId: 'step',
    x,
    y,
    data: {},
    get width(): number {
      throw new Error('culled node must not be measured');
    },
  };
}

describe('边粗筛（bbox ∩ 剔除矩形，先于锚点与路径串）', () => {
  it('视口外整条剔除；横穿视口的长边（两端在外）保留', () => {
    const nodes = [
      node('a', 10, 10),
      node('b', 200, 10),
      node('left', -300, 100),
      node('right', 500, 100),
      node('far-a', -900, 900),
      node('far-b', -600, 900),
    ];
    const g = graph(nodes, [
      edge('inside', 'a', 'b'),
      edge('cross', 'left', 'right'),
      edge('away', 'far-a', 'far-b'),
    ]);
    const model = linkRenderModel({ registry }, g, idle, { cull: cullOf(nodes) });
    expect(model.edges.map((e) => e.id)).toEqual(['inside', 'cross']);
    // 长边仍算出完整路径串（锚点不依赖端点 DOM 挂载）：left.out=(140,134)
    expect(model.edges[1]!.d).toContain('M -140 134');
  });

  it('pinned 边恒在（圈外也保留）；gesture 改连的隐藏边照旧不出现', () => {
    const nodes = [
      node('a', 10, 10),
      node('b', 200, 10),
      node('far-a', 3000, 3000),
      node('far-b', 3200, 3000),
    ];
    const g = graph(nodes, [edge('inside', 'a', 'b'), edge('far', 'far-a', 'far-b')]);
    const model = linkRenderModel({ registry }, g, idle, {
      cull: cullOf(nodes, { pinnedEdgeIds: new Set(['far']) }),
    });
    expect(model.edges.map((e) => e.id)).toEqual(['inside', 'far']);
    const moving = linkRenderModel(
      { registry },
      g,
      {
        kind: 'drag',
        origin: { nodeId: 'b', portId: 'in', side: 'input' },
        current: { x: 0, y: 0 },
        hover: undefined,
        valid: true,
        movedEdgeId: 'far',
      },
      { cull: cullOf(nodes, { pinnedEdgeIds: new Set(['far']) }) },
    );
    expect(moving.edges.map((e) => e.id)).toEqual(['inside']);
  });

  it('reroute 在视口内、两端在外 → 边保留且中间点生成 dot；圈外边零 dot', () => {
    const nodes = [node('a', -400, -300), node('b', -200, -400), node('c', 2000, 2000)];
    const g = graph(nodes, [
      edge('via', 'a', 'b', [{ x: 200, y: 200 }]),
      edge('far', 'c', 'c', [{ x: 5000, y: 5000 }]),
    ]);
    const model = linkRenderModel({ registry }, g, idle, { cull: cullOf(nodes) });
    expect(model.edges.map((e) => e.id)).toEqual(['via']);
    expect(model.reroutes.map((d) => d.key)).toEqual(['via:0']);
  });

  it('粗筛先于锚点/路径/类型解析：被剔除边的源节点测宽即炸', () => {
    const near = [node('a', 10, 10), node('b', 200, 10)];
    const boom = explodingNode('boom', 5000, 5000);
    const all = [...near, boom, node('far-b', 5200, 5000)];
    const g = graph(all, [edge('inside', 'a', 'b'), edge('boom-edge', 'boom', 'far-b')]);
    const model = linkRenderModel({ registry }, g, idle, {
      cull: { rect: viewportRect, scale: 1, nodeRects: rectsOf(all) },
    });
    expect(model.edges.map((e) => e.id)).toEqual(['inside']);
  });

  it('端口点只给可见节点（圈外节点零 dot）', () => {
    const nodes = [node('a', 10, 10), node('b', 200, 10), node('far', 2000, 2000)];
    const g = graph(nodes, [edge('e', 'a', 'b'), edge('far-edge', 'far', 'far')]);
    const model = linkRenderModel({ registry }, g, idle, { cull: cullOf(nodes) });
    expect(model.ports.map((p) => p.nodeId)).toEqual(['a', 'a', 'b', 'b']);
  });

  it('cull 缺省：既有全量行为不变（全部边/端口点/中继点）', () => {
    const nodes = [node('a', 10, 10), node('b', 200, 10), node('far', 2000, 2000)];
    const g = graph(nodes, [
      edge('e', 'a', 'b', [{ x: 250, y: 100 }]),
      edge('far-edge', 'far', 'far'),
    ]);
    const model = linkRenderModel({ registry }, g, idle);
    expect(model.edges.map((e) => e.id)).toEqual(['e', 'far-edge']);
    expect(model.ports).toHaveLength(6);
    expect(model.reroutes.map((d) => d.key)).toEqual(['e:0']);
  });
});

describe('跨线桥只吃可见集（O(E²) 随可见集收缩）', () => {
  it('edgeJump 开启 + 被剔除边不得参与两两检测（被剔除节点测宽即炸）', () => {
    const near = [node('a', 10, 10), node('b', 200, 10)];
    const boom = explodingNode('boom', 5000, 5000);
    const all = [...near, boom, node('far-b', 5200, 5000)];
    const g = graph(all, [edge('inside', 'a', 'b'), edge('boom-edge', 'boom', 'far-b')]);
    const model = linkRenderModel({ registry }, g, idle, {
      edgeJump: true,
      edgeShape: 'straight',
      cull: { rect: viewportRect, scale: 1, nodeRects: rectsOf(all) },
    });
    expect(model.edges.map((e) => e.id)).toEqual(['inside']);
  });
});
