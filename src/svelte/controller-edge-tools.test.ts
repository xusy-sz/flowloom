// controller 边工具公共面（票 14）：removeEdge 恰一张快照/未知边 no-op 零快照、
// 只读程序化恒放行；clearEdgeSelection 只清边集、保留节点选区、零图变零快照
// （进入 edgeHidden 时由渲染层调用）。
import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../kernel/index';
import type { CanvasGraphState } from '../kernel/index';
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

/** a(0,0)/b(200,0)/c(400,0)：e1=a→b、e2=b→c。 */
function demoGraph(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  g = addNode(g, { id: 'c', typeId: 't', x: 400, y: 0, data: {} });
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

describe('controller 边工具公共面（票 14）', () => {
  it('removeEdge 删边：恰一张快照、undo 一次复原；边选中一并修剪', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    expect(c.selectEdge('e1')).toBe(true);
    expect(c.canUndo()).toBe(false);
    expect(c.removeEdge('e1')).toBe(true);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e2']);
    expect(c.getSelectedEdges()).toEqual([]);
    expect(c.canUndo()).toBe(true);
    expect(c.undo()).toBe(true);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(c.canUndo()).toBe(false); // 只此一张
    expect(c.removeEdge('e2')).toBe(true);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e1']);
  });

  it('未知边 removeEdge=no-op：false、图同引用、零快照零通知', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    const graph = c.getState();
    let notifications = 0;
    c.subscribe(() => (notifications += 1));
    expect(c.removeEdge('ghost')).toBe(false);
    expect(c.getState()).toBe(graph);
    expect(c.canUndo()).toBe(false);
    expect(notifications).toBe(0);
  });

  it('只读姿态：用户手势路径由渲染层隐藏，程序化 removeEdge 恒放行', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    c.setReadOnly(true);
    expect(c.removeEdge('e1')).toBe(true);
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e2']);
    expect(c.canUndo()).toBe(true);
  });

  it('isEdgeLocked：任一端锁定=冻结（ids/谓词同源）；removeEdge 程序化不受限', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    expect(c.isEdgeLocked('e1')).toBe(false);
    c.setNodeLocks({ ids: ['a'] });
    expect(c.isEdgeLocked('e1')).toBe(true); // a→b：from 端锁定
    expect(c.isEdgeLocked('e2')).toBe(false); // b→c：两端皆未锁
    c.setNodeLocks({ predicate: (node) => node.id === 'c' });
    expect(c.isEdgeLocked('e2')).toBe(true); // to 端谓词锁定
    expect(c.isEdgeLocked('ghost')).toBe(false); // 未知边
    expect(c.removeEdge('e1')).toBe(true); // 程序化面不查锁
    expect(c.getState().edges.map((e) => e.id)).toEqual(['e2']);
  });

  it('clearEdgeSelection 只清边集：节点选区保留、零图变零快照、无变化 false', () => {
    const c = createCanvasController({ registry, initialGraph: demoGraph() });
    c.dispatchInput({ type: 'pointer-down', x: 80, y: 24, button: 0, modifiers: [] });
    c.dispatchInput({ type: 'pointer-up', x: 80, y: 24, modifiers: [] });
    expect(c.getSelectedNodes().map((n) => n.id)).toEqual(['a']);
    expect(c.selectEdge('e1', { additive: true })).toBe(true);
    const graph = c.getState();
    let notifications = 0;
    c.subscribe(() => (notifications += 1));
    expect(c.clearEdgeSelection()).toBe(true);
    expect([...(c.getSelectionState().edges ?? [])]).toEqual([]);
    expect(c.getSelectedNodes().map((n) => n.id)).toEqual(['a']);
    expect(c.getState()).toBe(graph);
    expect(c.canUndo()).toBe(false);
    expect(notifications).toBe(1);
    expect(c.clearEdgeSelection()).toBe(false);
    expect(notifications).toBe(1);
  });
});
