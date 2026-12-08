// controller 边选中公共面（票 13）：getSelectedEdges 图序投影 / selectEdge 校验与
// 增选 / 零图变零快照 / 变更恰一次通知 / Delete 节点+边一张快照 undo / 锁面冻结边 /
// 只读允许选中但拦 Delete——headless 门面测试（真 controller，不 mount）。
import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../kernel/index';
import type { CanvasGraphState, ModifierKey } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';

const registry = createNodeRegistry([
  {
    typeId: 't',
    label: 'T',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** a(0,0)/b(200,0)/c(400,0)/d(0,200)：e1=a→b、e2=b→c（端口行心 y=34）。 */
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
const del = (c: ReturnType<typeof createCanvasController>) =>
  c.dispatchInput({ type: 'key-down', key: 'Delete', modifiers: noMod });

describe('controller 边选中公共面（票 13）', () => {
  it('getSelectedEdges 空数组；selectEdge 替换选中：图零变化、零快照、恰一次通知', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    expect(c.getSelectedEdges()).toEqual([]);
    let notifications = 0;
    c.subscribe(() => (notifications += 1));
    const graph = c.getState();
    expect(c.selectEdge('e1')).toBe(true);
    expect(notifications).toBe(1);
    expect(c.getState()).toBe(graph); // 零图变
    expect(c.canUndo()).toBe(false); // 零快照
    expect([...(c.getSelectionState().edges ?? [])]).toEqual(['e1']);
    expect(c.getSelectionState().selected.size).toBe(0); // 节点清空
    const picked = c.getSelectedEdges();
    expect(picked.map((e) => e.id)).toEqual(['e1']);
    expect(picked[0]).toBe(graph.edges[0]); // 对象同引用
    expect(c.getSelectedNodes()).toEqual([]);
  });

  it('additive=边与节点选区共存；再选同边切换减选', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    click(c, 80, 24); // 点 a（节点中心）
    expect(c.getSelectedNodes().map((n) => n.id)).toEqual(['a']);
    expect(c.selectEdge('e2', { additive: true })).toBe(true);
    expect(c.getSelectedNodes().map((n) => n.id)).toEqual(['a']);
    expect(c.getSelectedEdges().map((e) => e.id)).toEqual(['e2']);
    expect(c.selectEdge('e2', { additive: true })).toBe(true);
    expect(c.getSelectedEdges()).toEqual([]);
    expect(c.getSelectedNodes().map((n) => n.id)).toEqual(['a']);
  });

  it('未知边/同值重复=no-op：false、零通知、选区同引用', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    expect(c.selectEdge('e1')).toBe(true);
    let notifications = 0;
    c.subscribe(() => (notifications += 1));
    const state = c.getSelectionState();
    expect(c.selectEdge('e1')).toBe(false);
    expect(c.selectEdge('ghost')).toBe(false);
    expect(notifications).toBe(0);
    expect(c.getSelectionState()).toBe(state);
  });

  it('Delete 节点+边一张快照：undo 一次全复原；边选中一并清空', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    click(c, 80, 24); // 选 a
    c.selectEdge('e2', { additive: true }); // 共存选 e2（不连 a）
    expect(c.canUndo()).toBe(false);
    del(c);
    const after = c.getState();
    expect(after.nodes.map((n) => n.id)).toEqual(['b', 'c', 'd']);
    expect(after.edges).toEqual([]); // e1 随 a 级联、e2 显式删
    expect(c.getSelectedEdges()).toEqual([]);
    expect(c.canUndo()).toBe(true);
    expect(c.undo()).toBe(true);
    expect(c.getState().nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(c.canUndo()).toBe(false); // 只此一张
  });

  it('锁面：冻结边选中可、Delete 整单 no-op 零快照；自由边照删', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    c.setNodeLocks({ ids: ['a'] }); // e1=a→b 冻结
    expect(c.selectEdge('e1')).toBe(true); // 选中不受锁拦
    del(c);
    expect(c.getSelectedEdges().map((e) => e.id)).toEqual(['e1']);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(c.canUndo()).toBe(false);
    expect(c.selectEdge('e2', { additive: true })).toBe(true);
    del(c);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e1']); // 自由边删、冻结保
    expect(c.getSelectedEdges().map((e) => e.id)).toEqual(['e1']); // 存活者保选
    expect(c.undo()).toBe(true);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e1', 'e2']);
  });

  it('只读：selectEdge 照常（选=看），Delete 被拦且零快照', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    c.setReadOnly(true);
    const graph = c.getState();
    expect(c.selectEdge('e1')).toBe(true);
    expect(c.getSelectedEdges().map((e) => e.id)).toEqual(['e1']);
    del(c);
    expect(c.getState()).toBe(graph);
    expect(c.canUndo()).toBe(false);
    expect(c.getSelectedEdges().map((e) => e.id)).toEqual(['e1']);
  });
});
