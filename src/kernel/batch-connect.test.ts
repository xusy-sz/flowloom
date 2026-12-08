// 多选批量连线内核件（票 16，spec §4.13）：逐源找兼容输出口+既有连接校验逐条
// 刷卡（锁单/矩阵/谓词同源）、全兼容者建边/不兼容跳过、零条同引用 no-op；目标
// 端口多条边由宿主 ConnectionRules 决定（不新增基数规则）。
import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addNode,
  connectSelectionTo,
  createGraph,
  resolveNodeLocks,
  type CanvasGraphState,
} from './index';
import { createNodeRegistry } from './registry';

const registry = createNodeRegistry([
  {
    typeId: 'src',
    label: '源',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
  {
    typeId: 'sink',
    label: '汇',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [],
  },
  {
    typeId: 'multi',
    label: '双口汇',
    inputs: [
      { portId: 'a', label: 'A' },
      { portId: 'b', label: 'B' },
    ],
    outputs: [],
  },
  {
    typeId: 'no-out',
    label: '无出口',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [],
  },
  {
    typeId: 'typed',
    label: '类型源',
    inputs: [],
    outputs: [{ portId: 'out', label: '出', typeId: 'num' }],
  },
]);

/** s1/s2/s3 三个普通源 + t(单入口汇)/m(双入口汇)/n(无出口源)。 */
function demoGraph(): CanvasGraphState {
  let graph = createGraph();
  const add = (id: string, typeId: string, x: number, y: number) => {
    graph = addNode(graph, { id, typeId, x, y, data: {} });
  };
  add('s1', 'src', 0, 0);
  add('s2', 'src', 0, 120);
  add('s3', 'src', 0, 240);
  add('t', 'sink', 400, 0);
  add('m', 'multi', 400, 120);
  add('n', 'no-out', 400, 240);
  add('x', 'typed', 400, 360); // 无输入口节点（typed 只有输出）
  return graph;
}

const env = { registry };

describe('connectSelectionTo（票 16）', () => {
  it('节点目标：逐源建边，全兼容 created=源数、skipped=0；原图引用不变', () => {
    const graph = demoGraph();
    const result = connectSelectionTo(graph, ['s1', 's2'], { nodeId: 't' }, env);
    expect(result.created).toBe(2);
    expect(result.skipped).toBe(0);
    expect(result.graph).not.toBe(graph);
    expect(graph.edges).toHaveLength(0); // 纯函数：入参不改
    expect(result.graph.edges).toHaveLength(2);
    expect(result.graph.edges.map((e) => [e.from, e.to])).toEqual([
      [
        { nodeId: 's1', portId: 'out' },
        { nodeId: 't', portId: 'in' },
      ],
      [
        { nodeId: 's2', portId: 'out' },
        { nodeId: 't', portId: 'in' },
      ],
    ]);
    expect(new Set(result.graph.edges.map((e) => e.id)).size).toBe(2); // id 不撞
  });

  it('跳过不兼容：无出口的源/未知源计入 skipped，其余照建', () => {
    const graph = demoGraph();
    const result = connectSelectionTo(graph, ['s1', 'n', 'ghost'], { nodeId: 't' }, env);
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(2);
    expect(result.graph.edges).toHaveLength(1);
    expect(result.graph.edges[0]!.from.nodeId).toBe('s1');
  });

  it('零条 no-op：目标缺输入口/目标不存在 → 同图引用、created=0、全部 skipped', () => {
    const graph = demoGraph();
    const noPort = connectSelectionTo(graph, ['s1', 's2'], { nodeId: 'x' }, env);
    expect(noPort.created).toBe(0);
    expect(noPort.skipped).toBe(2);
    expect(noPort.graph).toBe(graph);
    const ghost = connectSelectionTo(graph, ['s1', 's2'], { nodeId: 'ghost' }, env);
    expect(ghost.created).toBe(0);
    expect(ghost.skipped).toBe(2);
    expect(ghost.graph).toBe(graph);
    const empty = connectSelectionTo(graph, [], { nodeId: 't' }, env);
    expect(empty.created).toBe(0);
    expect(empty.skipped).toBe(0);
    expect(empty.graph).toBe(graph);
  });

  it('目标端口多条边由 ConnectionRules 决定：无校验=逐源各一条；谓词拒后续=跳过', () => {
    const graph = demoGraph();
    const all = connectSelectionTo(graph, ['s1', 's2', 's3'], { nodeId: 't' }, env);
    expect(all.created).toBe(3); // 不内建单连基数
    expect(all.graph.edges).toHaveLength(3);
    let calls = 0;
    const gated = connectSelectionTo(
      graph,
      ['s1', 's2', 's3'],
      { nodeId: 't' },
      {
        registry,
        rules: { isValidConnection: () => (calls += 1) <= 2 },
      },
    );
    expect(gated.created).toBe(2);
    expect(gated.skipped).toBe(1);
    expect(calls).toBe(3); // 每条候选各刷一次
  });

  it('矩阵拒绝：端口 typeId 不在兼容名单 → 全跳过', () => {
    let graph = demoGraph();
    graph = addNode(graph, { id: 'tx', typeId: 'typed', x: 0, y: 360, data: {} });
    const result = connectSelectionTo(
      graph,
      ['tx'],
      { nodeId: 't' },
      {
        registry,
        rules: { portTypeCompat: { num: ['text'] } },
      },
    );
    expect(result.created).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.graph).toBe(graph);
  });

  it('锁面：锁定目标全跳过；锁定源只跳过该源', () => {
    const graph = demoGraph();
    const lockedTarget = resolveNodeLocks({ ids: ['t'] });
    expect(
      connectSelectionTo(graph, ['s1', 's2'], { nodeId: 't' }, { registry, locks: lockedTarget })
        .created,
    ).toBe(0);
    const lockedSource = resolveNodeLocks({ ids: ['s2'] });
    const partial = connectSelectionTo(
      graph,
      ['s1', 's2'],
      { nodeId: 't' },
      {
        registry,
        locks: lockedSource,
      },
    );
    expect(partial.created).toBe(1);
    expect(partial.skipped).toBe(1);
    expect(partial.graph.edges[0]!.from.nodeId).toBe('s1');
  });

  it('指定目标端口：节点目标的缺省口=首个输入口；显式 portId 改走该口', () => {
    const graph = demoGraph();
    const first = connectSelectionTo(graph, ['s1'], { nodeId: 'm' }, env);
    expect(first.graph.edges[0]!.to.portId).toBe('a');
    const second = connectSelectionTo(graph, ['s1', 's2'], { nodeId: 'm', portId: 'b' }, env);
    expect(second.graph.edges.map((e) => e.to.portId)).toEqual(['b', 'b']);
  });

  it('重复边不建第二条：既有同线源计入 skipped', () => {
    let graph = demoGraph();
    graph = addEdge(graph, {
      id: 'e1',
      from: { nodeId: 's1', portId: 'out' },
      to: { nodeId: 't', portId: 'in' },
    });
    const result = connectSelectionTo(graph, ['s1', 's2'], { nodeId: 't' }, env);
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.graph.edges).toHaveLength(2);
  });

  it('边 id 分配器可注入（门面全局查重取号用）；缺省=机内 fle- 序号', () => {
    const graph = demoGraph();
    const injected = connectSelectionTo(
      graph,
      ['s1', 's2'],
      { nodeId: 't' },
      {
        registry,
        edgeId: (next) => `host-${next.edges.length + 1}`,
      },
    );
    expect(injected.graph.edges.map((e) => e.id)).toEqual(['host-1', 'host-2']);
    const fallback = connectSelectionTo(graph, ['s1'], { nodeId: 't' }, env);
    expect(fallback.graph.edges[0]!.id).toBe('fle-1');
  });
});
