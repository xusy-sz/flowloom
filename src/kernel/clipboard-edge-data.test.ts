import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from './graph';
import {
  clipboardFromSelection,
  parseClipboard,
  pasteClipboard,
  serializeClipboard,
  type ClipboardIdAllocator,
} from './clipboard';
import type { CanvasGraphState } from './types';

/** 剪贴板边数据（票 15，spec D2）：复制→JSON 文本→解析→粘贴往返保留语义 data；
 * 旧载荷（边无 data 键）照读不炸。 */
function demoGraph(data?: Readonly<Record<string, unknown>>): CanvasGraphState {
  let g = addNode(createGraph(), { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  return addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
    ...(data === undefined ? {} : { data }),
  });
}

function stubAllocator(): ClipboardIdAllocator {
  let n = 0;
  let e = 0;
  return { nodeId: () => `n${(n += 1)}`, edgeId: () => `c${(e += 1)}` };
}

describe('剪贴板边数据（票 15）', () => {
  it('复制载荷带边 data；JSON 文本往返后粘贴仍保留（深等）', () => {
    const data = { kind: 'condition', nested: { b: 2, a: 1 } };
    const payload = clipboardFromSelection(demoGraph(data), new Set(['a', 'b']))!;
    expect(payload.edges[0]?.data).toEqual(data);
    expect(serializeClipboard(payload)).toContain('"data"');

    const parsed = parseClipboard(serializeClipboard(payload))!;
    const result = pasteClipboard(parsed, createGraph(), { x: 10, y: 20 }, stubAllocator());
    expect(result.edges[0]?.data).toEqual(data);
    expect(result.edges[0]?.data).not.toBe(data); // JSON 边界：新对象
  });

  it('旧载荷边无 data：解析/粘贴照常，结果 data undefined', () => {
    const legacy = {
      version: 1,
      origin: { x: 0, y: 0 },
      nodes: [
        { id: 'a', typeId: 't', dx: 0, dy: 0, data: {} },
        { id: 'b', typeId: 't', dx: 200, dy: 0, data: {} },
      ],
      edges: [{ from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } }],
    };
    const parsed = parseClipboard(JSON.stringify(legacy))!;
    const result = pasteClipboard(parsed, createGraph(), { x: 0, y: 0 }, stubAllocator());
    expect(result.edges[0]?.data).toBeUndefined();
  });
});
