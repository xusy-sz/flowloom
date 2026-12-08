// @vitest-environment jsdom
// controller.setEdgeData（票 15）：边语义数据浅合并写入门面——恰一张快照可撤销、
// 未知边/空 patch 零快照拒绝（同引用不通知）、只读姿态只拦用户手势而程序化面恒放行
// （repo 口径：只读不拦程序化写）。
import { describe, expect, it, vi } from 'vitest';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasGraphState } from '../kernel/types';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller-types';

const registry = createNodeRegistry([
  {
    typeId: 't',
    label: 'T',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** 初始图（初始态不进快照队列）：e1 已带宿主 data，a/b 各一节点。 */
function initialGraph(): CanvasGraphState {
  return {
    nodes: [
      { id: 'a', typeId: 't', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 't', x: 200, y: 0, data: {} },
    ],
    edges: [
      {
        id: 'e1',
        from: { nodeId: 'a', portId: 'out' },
        to: { nodeId: 'b', portId: 'in' },
        data: { kind: 'condition', label: '若' },
      },
    ],
    groups: [],
    subgraphs: [],
  };
}

function createTestController() {
  return createCanvasController({ registry, initialGraph: initialGraph() });
}

function edgeData(c: CanvasController) {
  return c.getState().edges[0]?.data;
}

describe('controller.setEdgeData（票 15）', () => {
  it('浅合并 patch：覆写同键/保留其余键；订阅一次；恰一张快照 undo/redo', () => {
    const c = createTestController();
    const listener = vi.fn();
    c.subscribe(listener);
    expect(c.setEdgeData('e1', { label: '否则', state: 'ok' })).toBe(true);
    expect(edgeData(c)).toEqual({ kind: 'condition', label: '否则', state: 'ok' });
    expect(listener).toHaveBeenCalledTimes(1);

    expect(c.undo()).toBe(true);
    expect(edgeData(c)).toEqual({ kind: 'condition', label: '若' });
    expect(c.redo()).toBe(true);
    expect(edgeData(c)).toEqual({ kind: 'condition', label: '否则', state: 'ok' });
  });

  it('未知边/空 patch：false 零快照零通知、图同引用', () => {
    const c = createTestController();
    const before = c.getState();
    const listener = vi.fn();
    c.subscribe(listener);
    expect(c.setEdgeData('ghost', { label: 'x' })).toBe(false);
    expect(c.setEdgeData('e1', {})).toBe(false);
    expect(c.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    expect(c.canUndo()).toBe(false);
  });

  it('只读姿态放行程序化写入（只拦用户手势，repo 纪律同款）', () => {
    const c = createTestController();
    c.setReadOnly(true);
    expect(c.setEdgeData('e1', { state: 'done' })).toBe(true);
    expect(edgeData(c)).toEqual({ kind: 'condition', label: '若', state: 'done' });
    c.setReadOnly(false);
  });

  it('边 data 进语义序列化半边（toUiFormat 可观测）', () => {
    const c = createTestController();
    c.setEdgeData('e1', { state: 'done' });
    expect(c.toUiFormat().semantic.edges[0]?.data).toEqual({
      kind: 'condition',
      label: '若',
      state: 'done',
    });
  });
});
