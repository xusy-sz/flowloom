// 视口剔除纯函数（票 15）：剔除矩形/闭区间相交/节点/组/边的空间口径——node 环境
// 直测；渲染接线与动画接缝归 jsdom 挂载缝。口径表见 09 §3，公式与 viewport.ts
// 文件头同一约定（screen = (graph − offset) × scale）。
import { describe, expect, it } from 'vitest';
import type { CanvasEdge, CanvasGroup, CanvasNode } from './types';
import { createNodeRegistry } from './registry';
import type { DefSource } from './geometry';
import type { Bounds } from './viewport';
import {
  EDGE_CULL_PAD_PX,
  rectsIntersect,
  visibleEdges,
  visibleGraphRect,
  visibleGroups,
  visibleNodes,
} from './cull';
import type { PortWorld } from './hittest';

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

const source: DefSource = { registry };

function node(id: string, x: number, y: number, extra: Partial<CanvasNode> = {}): CanvasNode {
  return { id, typeId: 'step', x, y, data: {}, ...extra };
}

/** 160×68 节点（入/出各一行：24+20）。 */
const NODE_W = 160;
const NODE_H = 68;

describe('visibleGraphRect（剔除矩形）', () => {
  it('scale=1：screen=(graph−offset)×scale 约定下的四向 overscan 扩张', () => {
    expect(
      visibleGraphRect({ scale: 1, offsetX: 100, offsetY: 50 }, { width: 800, height: 600 }, 200),
    ).toEqual({ minX: -100, minY: -150, maxX: 1100, maxY: 850 });
  });

  it('scale=2：屏幕 px 的 overscan 折图单位（200px = 100 图单位），视口半幅减半', () => {
    expect(
      visibleGraphRect({ scale: 2, offsetX: 0, offsetY: 0 }, { width: 800, height: 600 }, 200),
    ).toEqual({ minX: -100, minY: -100, maxX: 500, maxY: 400 });
  });

  it('scale 取 min/max 不炸（0.1 / 4）；负坐标照常', () => {
    expect(
      visibleGraphRect(
        { scale: 0.1, offsetX: -300, offsetY: -200 },
        { width: 640, height: 480 },
        0,
      ),
    ).toEqual({ minX: -300, minY: -200, maxX: 6100, maxY: 4600 });
    expect(
      visibleGraphRect({ scale: 4, offsetX: 10, offsetY: 10 }, { width: 100, height: 100 }, 40),
    ).toEqual({ minX: 0, minY: 0, maxX: 45, maxY: 45 });
  });

  it('size 非正（0×0 / 零宽）或 scale 非正 → undefined（不可判定＝调用方 fail-open）', () => {
    const v = { scale: 1, offsetX: 0, offsetY: 0 };
    expect(visibleGraphRect(v, { width: 0, height: 0 }, 200)).toBeUndefined();
    expect(visibleGraphRect(v, { width: 0, height: 800 }, 200)).toBeUndefined();
    expect(visibleGraphRect(v, { width: 800, height: 0 }, 200)).toBeUndefined();
    expect(visibleGraphRect({ ...v, scale: 0 }, { width: 800, height: 600 }, 200)).toBeUndefined();
    expect(visibleGraphRect({ ...v, scale: -1 }, { width: 800, height: 600 }, 200)).toBeUndefined();
  });
});

describe('rectsIntersect（闭区间相交——贴边算相交）', () => {
  const a: Bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };

  it('重叠/包含/被包含 → true', () => {
    expect(rectsIntersect(a, { minX: 50, minY: 50, maxX: 150, maxY: 150 })).toBe(true);
    expect(rectsIntersect(a, { minX: -50, minY: -50, maxX: 150, maxY: 150 })).toBe(true);
    expect(rectsIntersect(a, { minX: 10, minY: 10, maxX: 20, maxY: 20 })).toBe(true);
  });

  it('四向贴边（闭区间）→ true；越过 0.001px → false', () => {
    expect(rectsIntersect(a, { minX: 100, minY: 50, maxX: 200, maxY: 60 })).toBe(true); // 右贴
    expect(rectsIntersect(a, { minX: -100, minY: 50, maxX: 0, maxY: 60 })).toBe(true); // 左贴
    expect(rectsIntersect(a, { minX: 50, minY: 100, maxX: 60, maxY: 200 })).toBe(true); // 下贴
    expect(rectsIntersect(a, { minX: 50, minY: -100, maxX: 60, maxY: 0 })).toBe(true); // 上贴
    expect(rectsIntersect(a, { minX: 100.001, minY: 50, maxX: 200, maxY: 60 })).toBe(false);
    expect(rectsIntersect(a, { minX: -100, minY: 50, maxX: -0.001, maxY: 60 })).toBe(false);
  });
});

describe('visibleNodes（节点矩形 ∩ 剔除矩形；输入序子序列）', () => {
  const rect: Bounds = { minX: 0, minY: 0, maxX: 400, maxY: 400 };

  it('相交保留、圈外剔除；结果保持输入序', () => {
    const nodes = [
      node('inside', 10, 10),
      node('right-edge', 400 - NODE_W, 10), // 右缘恰贴 rect.maxX=400
      node('out-right', 401, 10), // 左缘越界 1px
      node('below', 10, 500),
      node('span', -100, 100), // 横跨左缘
    ];
    expect(visibleNodes(source, nodes, rect).map((n) => n.id)).toEqual([
      'inside',
      'right-edge',
      'span',
    ]);
  });

  it('折叠 / content 型 / 未注册型全走 nodeSize 单一源——零端口折叠=32 高，content=精确高', () => {
    const contentRegistry = createNodeRegistry([
      {
        typeId: 'rich',
        label: '富',
        inputs: [],
        outputs: [],
        chrome: 'content',
        defaultSize: { width: 200, height: 120 },
      },
    ]);
    const richSource: DefSource = { registry: contentRegistry };
    const narrow: Bounds = { minX: 0, minY: 0, maxX: 200, maxY: 40 };
    const nodes = [
      node('collapsed', 0, 0, { collapsed: true }), // 高 32 → 相交
      node('expanded', 0, 0, { x: 300 }), // 默认 68 高，但 x=300 出界
      { id: 'rich', typeId: 'rich', x: 0, y: 100, data: {} }, // 高 120 → 与 40 界不相交
      { id: 'unknown', typeId: 'nope', x: 0, y: 350, data: {} }, // 未注册=160×48 → 出界
    ];
    // collapsed(0..32) 在界内；rich 从 y=100 起出界；unknown 350 出界
    expect(visibleNodes(richSource, nodes, narrow).map((n) => n.id)).toEqual(['collapsed']);
    const tall: Bounds = { minX: 0, minY: 0, maxX: 200, maxY: 150 };
    expect(visibleNodes(richSource, nodes, tall).map((n) => n.id)).toEqual(['collapsed', 'rich']);
  });

  it('pinned 恒收入（即使完全在圈外）；空图返回空数组', () => {
    const nodes = [node('a', 10, 10), node('far', 5000, 5000)];
    expect(visibleNodes(source, nodes, rect, new Set(['far'])).map((n) => n.id)).toEqual([
      'a',
      'far',
    ]);
    expect(visibleNodes(source, [], rect)).toEqual([]);
  });
});

describe('visibleGroups（组框相交；不看成员可见性）', () => {
  const rect: Bounds = { minX: 0, minY: 0, maxX: 400, maxY: 400 };
  const group = (id: string, x: number, y: number): CanvasGroup => ({
    id,
    memberIds: [],
    x,
    y,
    width: 100,
    height: 100,
  });

  it('相交即挂载（含贴边）；组框在视口内但无可见节点 → 仍挂载；整组在圈外 → 剔除', () => {
    const groups = [
      group('inside', 10, 10),
      group('touch', 400, 10), // 左缘贴 rect.maxX
      { id: 'cross', memberIds: [], x: -50, y: 50, width: 1000, height: 20 },
      group('outside', 500, 500),
    ];
    expect(visibleGroups(groups, rect).map((g) => g.id)).toEqual(['inside', 'touch', 'cross']);
  });
});

describe('visibleEdges（路径包围盒 ∩ 剔除矩形）', () => {
  function world(nodes: CanvasNode[]): PortWorld {
    return { registry, nodes };
  }

  function edge(
    id: string,
    from: string,
    to: string,
    reroutes?: CanvasEdge['reroutes'],
  ): CanvasEdge {
    return {
      id,
      from: { nodeId: from, portId: 'out' },
      to: { nodeId: to, portId: 'in' },
      ...(reroutes === undefined ? {} : { reroutes }),
    };
  }

  const rect: Bounds = { minX: 0, minY: 0, maxX: 400, maxY: 400 };

  it('两端都在视口外但路径横穿 → 挂载；整条在圈外 → 剔除', () => {
    const nodes = [
      node('left', -300, 100), // 右缘 −140
      node('right', 500, 100), // 左缘 500
      node('far-a', -500, 700),
      node('far-b', 900, 700),
    ];
    const edges = [edge('cross', 'left', 'right'), edge('away', 'far-a', 'far-b')];
    expect(visibleEdges(world(nodes), edges, rect, { scale: 1 }).map((e) => e.id)).toEqual([
      'cross',
    ]);
  });

  it('reroute 在视口内、两端在外 → 挂载（waypoints 包围盒含中继点）', () => {
    const nodes = [node('a', -400, -300), node('b', -200, -400)];
    const edges = [edge('via', 'a', 'b', [{ x: 200, y: 200 }]), edge('nope', 'a', 'b')];
    expect(visibleEdges(world(nodes), edges, rect, { scale: 1 }).map((e) => e.id)).toEqual(['via']);
  });

  it('pad 边界（屏幕 20px = 图 20 @scale1）：贴边 1px 内挂载、1px 外剔除', () => {
    const nodes = [node('a', -1000, 0), node('b', -180, 0), node('c', -181, 0)];
    const edges = [edge('at-pad', 'a', 'b'), edge('past-pad', 'a', 'c')];
    // b 矩形右缘 = -180+160 = -20；bbox 扩 20 → maxX=0 → 与 rect.minX=0 贴边（闭区间）
    // c 矩形右缘 = -181+160 = -21；扩 20 → maxX=-1 → 圈外
    expect(visibleEdges(world(nodes), edges, rect, { scale: 1 }).map((e) => e.id)).toEqual([
      'at-pad',
    ]);
  });

  it('padPx 缺省 EDGE_CULL_PAD_PX=20；padPx/scale 折图单位（scale=2 → 10 图单位）', () => {
    expect(EDGE_CULL_PAD_PX).toBe(20);
    const nodes = [node('a', -1000, 0), node('b', -175, 0)]; // b 右缘 −15
    const edges = [edge('e', 'a', 'b')];
    // scale=1 pad20 → maxX=5 → 相交；scale=2 pad10 → maxX=−5 → 圈外
    expect(visibleEdges(world(nodes), edges, rect, { scale: 1 })).toHaveLength(1);
    expect(visibleEdges(world(nodes), edges, rect, { scale: 2 })).toHaveLength(0);
  });

  it('nodeRects 传表复用（同口径）；缺省内部自建；nodeIndex 命中同结果', () => {
    const nodes = [node('a', -300, 100), node('b', 500, 100)];
    const edges = [edge('e', 'a', 'b')];
    const nodeRects = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y, ...sizeOf(n) }]));
    const worldWithIndex: PortWorld = {
      registry,
      nodes,
      nodeIndex: new Map(nodes.map((n) => [n.id, n])),
    };
    expect(visibleEdges(worldWithIndex, edges, rect, { scale: 1, nodeRects })).toHaveLength(1);
    expect(visibleEdges(worldWithIndex, edges, rect, { scale: 1 })).toHaveLength(1);
  });

  it('pinnedEdgeIds 恒收入（即使整条在圈外）；结果保持输入序', () => {
    const nodes = [node('a', 5000, 5000), node('b', 6000, 6000)];
    const edges = [edge('far-1', 'a', 'b'), edge('far-2', 'a', 'b')];
    expect(
      visibleEdges(world(nodes), edges, rect, { scale: 1, pinnedEdgeIds: new Set(['far-2']) }).map(
        (e) => e.id,
      ),
    ).toEqual(['far-2']);
  });

  it('端点节点缺失（悬边）不炸：有 reroute 照算、全无几何信息=保守挂载', () => {
    const edges = [
      edge('dangling', 'ghost-a', 'ghost-b'),
      edge('dangling-via', 'ghost-a', 'ghost-b', [{ x: 700, y: 700 }]),
    ];
    expect(visibleEdges(world([]), edges, rect, { scale: 1 }).map((e) => e.id)).toEqual([
      'dangling',
    ]);
  });

  it('空边集返回空数组', () => {
    expect(visibleEdges(world([]), [], rect, { scale: 1 })).toEqual([]);
  });
});

function sizeOf(n: CanvasNode) {
  return { width: n.width ?? NODE_W, height: n.height ?? NODE_H };
}
