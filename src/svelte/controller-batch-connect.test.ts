// controller 多选批量连线公共面（票 16）：created/skipped 计数、一次手势一张快照
// 可撤销、零条 no-op 零快照零通知、只读拦命令路（纯内核 connectSelectionTo 程序
// 化面恒放行）、连接校验单跳过后仍只落一张快照。
import { describe, expect, it } from 'vitest';
import { connectSelectionTo, createGraph, addNode } from '../kernel/index';
import type { CanvasGraphState, ModifierKey } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';

const registry = createNodeRegistry([
  {
    typeId: 'src',
    label: '源',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
  { typeId: 'sink', label: '汇', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
  { typeId: 'typed', label: '无入口', inputs: [], outputs: [{ portId: 'out', label: '出' }] },
]);

/** s1/s2/s3 源（显式 120×60，中心 (60,30)/(60,150)/(60,270)）+ t 汇 + x 无入口。 */
function demoGraph(): CanvasGraphState {
  let graph = createGraph();
  const add = (id: string, typeId: string, x: number, y: number) => {
    graph = addNode(graph, { id, typeId, x, y, width: 120, height: 60, data: {} });
  };
  add('s1', 'src', 0, 0);
  add('s2', 'src', 0, 120);
  add('s3', 'src', 0, 240);
  add('t', 'sink', 400, 0);
  add('x', 'typed', 400, 120);
  return graph;
}

const noMod: ModifierKey[] = [];
const click = (
  c: ReturnType<typeof createCanvasController>,
  x: number,
  y: number,
  modifiers: ModifierKey[] = noMod,
) => {
  c.dispatchInput({ type: 'pointer-down', x, y, button: 0, modifiers });
  c.dispatchInput({ type: 'pointer-up', x, y, modifiers });
};

/** 点选 s1 后 Shift 增选其余（node id 与点击中心一一对应）。 */
function selectSources(c: ReturnType<typeof createCanvasController>, ids: readonly string[]): void {
  const centers: Record<string, [number, number]> = {
    s1: [60, 30],
    s2: [60, 150],
    s3: [60, 270],
  };
  ids.forEach((id, index) => {
    const [x, y] = centers[id]!;
    click(c, x, y, index === 0 ? noMod : ['shift']);
  });
}

describe('controller.connectSelectionTo（票 16）', () => {
  it('逐源建边：created/skipped 计数、只落一张快照、undo 一次全撤、选区不变', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    selectSources(c, ['s1', 's2']);
    const selected = [...c.getSelectionState().selected].sort();
    let notifications = 0;
    c.subscribe(() => (notifications += 1));
    const result = c.connectSelectionTo({ nodeId: 't' });
    expect(result.created).toBe(2);
    expect(result.skipped).toBe(0);
    expect(c.getState().edges).toHaveLength(2);
    expect(c.getState().edges.map((e) => e.from.nodeId)).toEqual(['s1', 's2']);
    expect(result.graph).toBe(c.getState()); // 返回读面=已落账容器视图
    expect(notifications).toBe(1); // 一次手势一次通知
    expect([...c.getSelectionState().selected].sort()).toEqual(selected); // 选区不变
    expect(c.undo()).toBe(true);
    expect(c.getState().edges).toHaveLength(0); // 一张快照撤掉全部新建边
    expect(c.canUndo()).toBe(false);
  });

  it('不兼容跳过：无入口目标零条 no-op——同图引用、零快照、零通知', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    selectSources(c, ['s1', 's2']);
    let notifications = 0;
    c.subscribe(() => (notifications += 1));
    const graph = c.getState();
    const result = c.connectSelectionTo({ nodeId: 'x' });
    expect(result.created).toBe(0);
    expect(result.skipped).toBe(2);
    expect(result.graph).toBe(graph);
    expect(c.getState()).toBe(graph);
    expect(c.canUndo()).toBe(false);
    expect(notifications).toBe(0);
  });

  it('锁定目标=零条（既有连接校验同源）；部分源被校验单拒=其余照建仍一张快照', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    selectSources(c, ['s1', 's2']);
    c.setNodeLocks({ ids: ['t'] });
    expect(c.connectSelectionTo({ nodeId: 't' }).created).toBe(0);
    expect(c.canUndo()).toBe(false);
    c.setNodeLocks(undefined);
    c.setConnectionRules({ isValidConnection: (from) => from.node.id !== 's2' });
    const result = c.connectSelectionTo({ nodeId: 't' });
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(1);
    expect(c.getState().edges.map((e) => e.from.nodeId)).toEqual(['s1']);
    expect(c.undo()).toBe(true);
    expect(c.getState().edges).toHaveLength(0);
  });

  it('只读拦截命令路（零结果零快照）；内核纯函数程序化面恒放行', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    selectSources(c, ['s1', 's2']);
    c.setReadOnly(true);
    const graph = c.getState();
    const blocked = c.connectSelectionTo({ nodeId: 't' });
    expect(blocked.created).toBe(0);
    expect(blocked.skipped).toBe(0);
    expect(blocked.graph).toBe(graph);
    expect(c.getState()).toBe(graph);
    expect(c.canUndo()).toBe(false);
    const programmatic = connectSelectionTo(graph, ['s1', 's2'], { nodeId: 't' }, { registry });
    expect(programmatic.created).toBe(2); // 程序化 API 不受只读姿态管辖
    expect(programmatic.graph.edges).toHaveLength(2);
    expect(c.getState().edges).toHaveLength(0); // 纯函数不改控制器图
  });

  it('目标端口指定：多源连同一目标口（基数仍由宿主校验单裁量）', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    selectSources(c, ['s1', 's2', 's3']);
    const result = c.connectSelectionTo({ nodeId: 't', portId: 'in' });
    expect(result.created).toBe(3);
    expect(c.getState().edges.every((e) => e.to.portId === 'in')).toBe(true);
    expect(c.undo()).toBe(true);
    expect(c.getState().edges).toHaveLength(0);
  });
});
