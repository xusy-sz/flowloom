// kernel 外部尺寸门（票 04 §2/§6）：宽高从「派生字段恒拒」改为「content 档可写
// 几何；default 档仍词表派生」——形状守卫放行正有限数、类型裁决在应用路（有
// DefSource）；新客尺寸入存储形并供落位阶梯吃，既有 content 节点尺寸变更走
// applyExternal；整图镜像只在新客消费宽高、不差既有尺寸。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from './registry';
import { addNode, createGraph } from './graph';
import { applyExternalChangeSet, type ExternalChangeSet } from './external';
import { diffExternalGraph, type ExternalGraph } from './external-diff';
import type { CanvasGraphState, CanvasNode } from './types';

const registry = createNodeRegistry([
  { typeId: 'task', label: '任务', inputs: [], outputs: [] },
  {
    typeId: 'shot',
    label: '截图',
    chrome: 'content',
    defaultSize: { width: 320, height: 240 },
    inputs: [],
    outputs: [],
  },
]);
const source = { registry, subgraphs: [] };

function node(id: string, x = 0, y = 0): CanvasNode {
  return { id, typeId: 'task', x, y, data: {} };
}

function contentNode(id: string, width?: number, height?: number): CanvasNode {
  return { id, typeId: 'shot', x: 0, y: 0, width, height, data: {} };
}

function graphWith(...nodes: CanvasNode[]): CanvasGraphState {
  let graph = createGraph();
  for (const n of nodes) graph = addNode(graph, n);
  return graph;
}

function entryOf(graph: CanvasGraphState, id: string): CanvasNode {
  return graph.nodes.find((n) => n.id === id)!;
}

describe('external 尺寸形状守卫（票 04：宽高合法形状=正有限数）', () => {
  it('宽高非正/非有限/非数一律拒（形状坏指明字段）', () => {
    const g = graphWith(node('a'));
    const feed = (width: unknown): ExternalChangeSet =>
      ({ nodes: { upsert: [{ id: 'b', typeId: 'shot', width }] } }) as ExternalChangeSet;
    for (const bad of [0, -1, Number.NaN, Infinity, '300']) {
      expect(() => applyExternalChangeSet(source, g, feed(bad))).toThrow(/width.*正有限数/);
    }
    const badHeight = {
      nodes: { upsert: [{ id: 'b', typeId: 'shot', height: -20 }] },
    } as ExternalChangeSet;
    expect(() => applyExternalChangeSet(source, g, badHeight)).toThrow(/height.*正有限数/);
  });

  it('collapsed 仍拒（折叠是词表派生的呈现字段；消息不再点名宽高）', () => {
    const g = graphWith(node('a'));
    const fed = { nodes: { upsert: [{ id: 'b', typeId: 'task', collapsed: true }] } };
    expect(() => applyExternalChangeSet(source, g, fed as ExternalChangeSet)).toThrow(
      /折叠是词表派生的呈现字段/,
    );
    expect(() => applyExternalChangeSet(source, g, fed as ExternalChangeSet)).not.toThrow(/宽高/);
  });
});

describe('external 新客尺寸（票 04：content 档新客宽高入存储形）', () => {
  it('显式宽高落节点身；只给一侧时另一侧无键（走词表缺省）', () => {
    const next = applyExternalChangeSet(source, createGraph(), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot', width: 300, height: 100 }] },
    });
    expect(entryOf(next, 'c')).toMatchObject({ width: 300, height: 100 });
    const half = applyExternalChangeSet(source, createGraph(), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot', width: 300 }] },
    });
    expect(entryOf(half, 'c').width).toBe(300);
    expect(entryOf(half, 'c').height).toBeUndefined();
  });

  it('未给尺寸=无宽高键（content 档靠 defaultSize/常量派生——不写噪声）', () => {
    const next = applyExternalChangeSet(source, createGraph(), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot' }] },
    });
    expect(entryOf(next, 'c').width).toBeUndefined();
    expect(entryOf(next, 'c').height).toBeUndefined();
  });

  it('default 档新客携宽高：严格路抛教学错（病因+合法选项+恢复动词）', () => {
    const strict = { nodes: { upsert: [{ id: 'b', typeId: 'task', width: 300 }] } };
    expect(() => applyExternalChangeSet(source, createGraph(), strict)).toThrow(
      /新建节点携宽高.*chrome:'content'.*defaultSize/,
    );
  });

  it('default 档新客携宽高：resilient 路跳过尺寸仍落节点与 data', () => {
    const next = applyExternalChangeSet(
      source,
      createGraph(),
      { nodes: { upsert: [{ id: 'b', typeId: 'task', data: { v: 1 }, width: 300, height: 100 }] } },
      { resilient: true },
    );
    expect(entryOf(next, 'b')).toMatchObject({ id: 'b', typeId: 'task', data: { v: 1 } });
    expect(entryOf(next, 'b').width).toBeUndefined();
    expect(entryOf(next, 'b').height).toBeUndefined();
  });
});

describe('external 既有节点尺寸（票 04：仅 content 档可写）', () => {
  it('content 既有节点：宽高写入、data 同值保引用；全同值 no-op 同引用', () => {
    const g = graphWith(contentNode('c', 320, 240));
    const resized = applyExternalChangeSet(source, g, {
      nodes: { upsert: [{ id: 'c', width: 200, height: 120 }] },
    });
    expect(entryOf(resized, 'c')).toMatchObject({ width: 200, height: 120 });
    expect(entryOf(resized, 'c').data).toEqual({});
    const same = applyExternalChangeSet(source, resized, {
      nodes: { upsert: [{ id: 'c', width: 200, height: 120 }] },
    });
    expect(same).toBe(resized);
  });

  it('只递一侧：另一侧保存储值（不补 {} 噪声）', () => {
    const g = graphWith(contentNode('c', 320, 240));
    const wider = applyExternalChangeSet(source, g, {
      nodes: { upsert: [{ id: 'c', width: 500 }] },
    });
    expect(entryOf(wider, 'c')).toMatchObject({ width: 500, height: 240 });
  });

  it('data 与尺寸同递：两者都写（最小差分单次落图）', () => {
    const g = graphWith(contentNode('c', 320, 240));
    const next = applyExternalChangeSet(source, g, {
      nodes: { upsert: [{ id: 'c', data: { v: 2 }, height: 80 }] },
    });
    expect(entryOf(next, 'c')).toMatchObject({ width: 320, height: 80, data: { v: 2 } });
  });

  it('default 档既有节点携宽高：严格路抛教学错（content/defaultSize 二选一）', () => {
    const g = graphWith(node('a'));
    const fed = { nodes: { upsert: [{ id: 'a', width: 300 }] } };
    expect(() => applyExternalChangeSet(source, g, fed)).toThrow(
      /宽高只对 content 档.*chrome:'content'.*defaultSize/,
    );
  });

  it('default 档 resilient：跳过尺寸仍应用 data（不整单中止）', () => {
    const g = graphWith(node('a'));
    const next = applyExternalChangeSet(
      source,
      g,
      { nodes: { upsert: [{ id: 'a', data: { v: 3 }, width: 300, height: 100 }] } },
      { resilient: true },
    );
    expect(entryOf(next, 'a').data).toEqual({ v: 3 });
    expect(entryOf(next, 'a').width).toBeUndefined();
    expect(entryOf(next, 'a').height).toBeUndefined();
    // data 同值=纯尺寸被跳→同引用 no-op
    const noop = applyExternalChangeSet(
      source,
      next,
      { nodes: { upsert: [{ id: 'a', data: { v: 3 }, width: 999 }] } },
      { resilient: true },
    );
    expect(noop).toBe(next);
  });
});

describe('external 落位阶梯吃 entry 尺寸（票 04 §6：near/默认档按该尺寸居中与占检）', () => {
  it('near：垂直居中按新客尺寸（height 100 → y=24-50=-26）', () => {
    const next = applyExternalChangeSet(source, graphWith(node('a')), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot', near: 'a', width: 300, height: 100 }] },
    });
    expect(entryOf(next, 'c')).toMatchObject({ x: 220, y: -26, width: 300, height: 100 });
  });

  it('near：未递尺寸走 content defaultSize（320×240 → y=24-120=-96）', () => {
    const next = applyExternalChangeSet(source, graphWith(node('a')), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot', near: 'a' }] },
    });
    expect(entryOf(next, 'c')).toMatchObject({ x: 220, y: -96 });
  });

  it('near：占位检查与步幅按 entry 尺寸（被占沿 +x 步进 宽+60）', () => {
    const blocker: CanvasNode = {
      id: 'x',
      typeId: 'task',
      x: 220,
      y: -26,
      width: 300,
      height: 100,
      data: {},
    };
    const next = applyExternalChangeSet(source, graphWith(node('a'), blocker), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot', near: 'a', width: 300, height: 100 }] },
    });
    expect(entryOf(next, 'c')).toMatchObject({ x: 580, y: -26 });
  });

  it('默认档：包围盒右外缘一步垂直居中按 entry 尺寸（height 200 → y=24-100=-76）', () => {
    const next = applyExternalChangeSet(source, graphWith(node('a')), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot', width: 280, height: 200 }] },
    });
    expect(entryOf(next, 'c')).toMatchObject({ x: 220, y: -76 });
  });

  it('below 档仍只吃锚尺寸（新客尺寸只落存储形，不改 y）', () => {
    const next = applyExternalChangeSet(source, graphWith(node('a', 100, 50)), {
      nodes: { upsert: [{ id: 'c', typeId: 'shot', below: 'a', width: 300, height: 100 }] },
    });
    expect(entryOf(next, 'c')).toMatchObject({ x: 100, y: 178, width: 300, height: 100 });
  });
});

describe('整图镜像的宽高（票 04 §6：只在新客消费，既有尺寸不差）', () => {
  it('新客宽高入差分单并落图', () => {
    const incoming: ExternalGraph = {
      nodes: [{ id: 'c', typeId: 'shot', data: {}, width: 300, height: 100 }],
      edges: [],
      groups: [],
    };
    const changes = diffExternalGraph(createGraph(), incoming);
    expect(changes.nodes?.upsert?.[0]).toMatchObject({ width: 300, height: 100 });
    const applied = applyExternalChangeSet(source, createGraph(), changes);
    expect(entryOf(applied, 'c')).toMatchObject({ width: 300, height: 100 });
    expect(diffExternalGraph(applied, incoming).nodes).toBeUndefined(); // 对账收敛
  });

  it('既有节点 incoming 宽高不差尺寸（改尺寸走 applyExternal）', () => {
    const g = graphWith(contentNode('c', 320, 240));
    const sizeOnly = diffExternalGraph(g, {
      nodes: [{ id: 'c', typeId: 'shot', data: {}, width: 100, height: 100 }],
      edges: [],
      groups: [],
    });
    expect(sizeOnly.nodes).toBeUndefined(); // 整图镜像不差既有尺寸
    const withData = diffExternalGraph(g, {
      nodes: [{ id: 'c', typeId: 'shot', data: { v: 1 }, width: 100 }],
      edges: [],
      groups: [],
    });
    expect(withData.nodes?.upsert).toEqual([{ id: 'c', data: { v: 1 } }]); // 只带 data
  });

  it('整图形状守卫同吃宽高形状检查（坏值照拒）', () => {
    expect(() =>
      diffExternalGraph(createGraph(), {
        nodes: [{ id: 'c', typeId: 'shot', width: 0 }],
        edges: [],
        groups: [],
      }),
    ).toThrow(/width.*正有限数/);
  });
});
