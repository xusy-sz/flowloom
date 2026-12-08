import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from './graph';
import { fromUiFormat, semanticEdge, semanticHash, toUiFormat } from './serialize';
import type { CanvasUiFormat } from './types';

/** 边数据语义半边（票 15，spec §4.6/D2）：往返、旧档兼容、布局半边不重复、hash
 * 稳定序列化（键序无关）且无 data 时保持 1.34.0 基线值。 */
const viewport = { scale: 1, offsetX: 0, offsetY: 0 };

/** a(10,20) t1{k:1} / b(30,40) t2{} + e1=a.out→b.in（data 可选）。 */
function baseGraph(data?: Readonly<Record<string, unknown>>) {
  let g = addNode(createGraph(), { id: 'a', typeId: 't1', x: 10, y: 20, data: { k: 1 } });
  g = addNode(g, { id: 'b', typeId: 't2', x: 30, y: 40, data: {} });
  return addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
    ...(data === undefined ? {} : { data }),
  });
}

describe('边数据 UI 序列化（票 15）', () => {
  it('旧 UI 格式（边无 data）可读：语义边无 data 键、has 基线 hash、往返不变', () => {
    const ui = toUiFormat(baseGraph(), viewport);
    expect(ui.semantic.edges[0]).toEqual({
      id: 'e1',
      from: { nodeId: 'a', portId: 'out' },
      to: { nodeId: 'b', portId: 'in' },
    });
    expect('data' in ui.semantic.edges[0]!).toBe(false);
    // 1.34.0 基线固定值（改前实现独立算出）：无 data 不得扰动既有 hash。
    expect(semanticHash(ui)).toBe('d11e121f');
    expect(fromUiFormat(ui).edges[0]?.data).toBeUndefined();
  });

  it('新格式边 data 住语义半边往返；布局半边不重复 data', () => {
    const data = { kind: 'condition', label: '若', nested: { b: 2, a: 1 } };
    const ui = toUiFormat(baseGraph(data), viewport);
    expect(ui.semantic.edges[0]?.data).toEqual(data);
    expect(JSON.stringify(ui.layout)).not.toContain('"data"');
    const stored = JSON.parse(JSON.stringify(ui)) as CanvasUiFormat;
    expect(fromUiFormat(stored)).toEqual(baseGraph(data));
  });

  it('边 data 进 semanticHash：键序不扰动（固定值）、值变必变', () => {
    const canonical = semanticHash(
      toUiFormat(baseGraph({ kind: 'condition', weight: 2 }), viewport),
    );
    const reordered = semanticHash(
      toUiFormat(baseGraph({ weight: 2, kind: 'condition' }), viewport),
    );
    const changed = semanticHash(toUiFormat(baseGraph({ kind: 'condition', weight: 3 }), viewport));
    expect(canonical).toBe('a1a0afd6');
    expect(reordered).toBe(canonical);
    expect(changed).not.toBe(canonical);
  });

  it('semanticEdge 剥 reroutes 但保留 data（reroute 写回/排版清点共用单源）', () => {
    const edge = {
      id: 'e1',
      from: { nodeId: 'a', portId: 'out' },
      to: { nodeId: 'b', portId: 'in' },
      reroutes: [{ x: 1, y: 2 }],
      data: { kind: 'manual' },
    };
    expect(semanticEdge(edge)).toEqual({
      id: 'e1',
      from: { nodeId: 'a', portId: 'out' },
      to: { nodeId: 'b', portId: 'in' },
      data: { kind: 'manual' },
    });
  });
});
