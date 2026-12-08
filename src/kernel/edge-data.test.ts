import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from './graph';
import { updateEdgeData } from './edge-data';
import { insertReroute, removeReroute } from './reroute';
import { duplicateSelection } from './duplicate';
import type { CanvasGraphState } from './types';

/** 边数据内核面（票 15）：浅合并写入、reroute 写回/复制/落边全保留语义 data。 */
function graphWithData(): CanvasGraphState {
  let g = addNode(createGraph(), { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
    data: { kind: 'condition', label: '若' },
  });
  return addEdge(g, {
    id: 'e2',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
}

describe('updateEdgeData（票 15 浅合并）', () => {
  it('浅合并 patch：覆写同键、保留其余键；无关键不动，其余边结构共享', () => {
    const g = graphWithData();
    const next = updateEdgeData(g, 'e1', { label: '否则', state: 'ok' });
    expect(next).not.toBe(g);
    expect(next.edges[0]?.data).toEqual({ kind: 'condition', label: '否则', state: 'ok' });
    expect(next.edges[1]).toBe(g.edges[1]);
    expect(g.edges[0]?.data).toEqual({ kind: 'condition', label: '若' }); // 纯函数不改入参
  });

  it('未知边/空 patch = 同引用 no-op（门面零快照依据）', () => {
    const g = graphWithData();
    expect(updateEdgeData(g, 'ghost', { a: 1 })).toBe(g);
    expect(updateEdgeData(g, 'e1', {})).toBe(g);
  });

  it('addEdge 接受 data 原样落图（边身份+宿主载荷一包）', () => {
    const g = graphWithData();
    expect(g.edges[0]).toMatchObject({ id: 'e1', data: { kind: 'condition', label: '若' } });
  });
});

describe('边 data 随既有写回/复制路径保留（票 15）', () => {
  it('reroute 插入再摘除回语义边投影形：data 不丢、reroutes 键消失', () => {
    let g = graphWithData();
    g = insertReroute(g, 'e1', 0, { x: 50, y: 50 });
    expect(g.edges[0]?.data).toEqual({ kind: 'condition', label: '若' });
    g = removeReroute(g, 'e1', 0);
    expect(g.edges[0]?.reroutes).toBeUndefined();
    expect(g.edges[0]?.data).toEqual({ kind: 'condition', label: '若' });
  });

  it('duplicateSelection 复制内部边时 data 随副本走（外部边不带入）', () => {
    let n = 0;
    let e = 0;
    let grp = 0;
    const result = duplicateSelection(graphWithData(), new Set(['a', 'b']), {
      alloc: {
        nodeId: () => `n${(n += 1)}`,
        edgeId: () => `c${(e += 1)}`,
        groupId: () => `g${(grp += 1)}`,
      },
    });
    const copied = result.graph.edges.filter((edge) => edge.id.startsWith('c'));
    expect(copied).toHaveLength(2);
    expect(copied[0]?.data).toEqual({ kind: 'condition', label: '若' });
    expect(copied[1]?.data).toBeUndefined();
  });
});
