// link-render 缩放档模型缝（票 20，19 §5）：低配档边=骨架——路径保留（无桥时
// d 与全量档相同）、无箭头、无中继点、端口点只给逐节点回全量集、`detectEdgeJumps`
// 不执行；中间档与全量档逐字相同。
import { describe, expect, it, vi } from 'vitest';
import { createNodeRegistry } from '../kernel/registry';
import { initialLinkMachineState } from '../kernel/link';
import { addEdge, addNode, createGraph } from '../kernel/index';
import { detectEdgeJumps, type EdgeJumpCut } from './edge-jump';
import { linkRenderModel } from './link-render';
import * as edgeJumpModule from './edge-jump';

const registry = createNodeRegistry([
  {
    typeId: 'free',
    label: '自由',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

const gesture = initialLinkMachineState().gesture;

/** X 交叉：e1 a.out(160,34)→b.in(300,234)；e2 c.out(160,234)→d.in(300,34)。 */
function cross() {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 'free', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 'free', x: 300, y: 200, data: {} });
  g = addNode(g, { id: 'c', typeId: 'free', x: 0, y: 200, data: {} });
  g = addNode(g, { id: 'd', typeId: 'free', x: 300, y: 0, data: {} });
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
    reroutes: [{ x: 100, y: 100 }],
  });
  return addEdge(g, {
    id: 'e2',
    from: { nodeId: 'c', portId: 'out' },
    to: { nodeId: 'd', portId: 'in' },
  });
}

function render(extras: Parameters<typeof linkRenderModel>[3]) {
  return linkRenderModel({ registry }, cross(), gesture, { edgeShape: 'straight', ...extras });
}

describe('link-render 低配档骨架（票 20，19 §5）', () => {
  it('低配：路径逐边保留、无箭头、无中继点；d 与全量档（无桥）逐字相同', () => {
    const full = render({ edgeJump: false });
    const low = render({ edgeJump: true, lod: 'low' });
    expect(full.edges).toHaveLength(2);
    expect(low.edges).toHaveLength(2);
    expect(low.edges.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(low.edges.every((e) => e.arrow === undefined)).toBe(true);
    expect(full.edges.every((e) => e.arrow !== undefined)).toBe(true);
    expect(low.reroutes).toEqual([]);
    expect(full.reroutes).toHaveLength(1);
    expect(low.edges.every((e) => !e.d.includes('A'))).toBe(true); // 桥弧=0
    for (const edge of low.edges) {
      expect(edge.d).toBe(full.edges.find((e) => e.id === edge.id)?.d);
    }
  });

  it('低配：端口点只给回全量节点（lodFullNodeIds），其余节点零端口点', () => {
    const low = render({ lod: 'low', lodFullNodeIds: new Set(['a']) });
    expect(low.ports.length).toBeGreaterThan(0);
    expect(low.ports.every((dot) => dot.nodeId === 'a')).toBe(true);
    expect(low.ports.map((dot) => dot.key)).toEqual(['a:input:in', 'a:output:out']);
    const none = render({ lod: 'low' });
    expect(none.ports).toEqual([]);
  });

  it('低配 + edgeJump：`detectEdgeJumps` 不执行（spy 零调用）', () => {
    const spy = vi.spyOn(edgeJumpModule, 'detectEdgeJumps');
    try {
      const low = render({ edgeJump: true, lod: 'low' });
      expect(spy).not.toHaveBeenCalled();
      expect(low.edges.every((e) => e.arrow === undefined)).toBe(true);
      // 对照组：全量档同输入会跑检测并插桥（d 与无桥串不同）
      const full = render({ edgeJump: true });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(full.edges[1]?.d).not.toBe(render({ edgeJump: false }).edges[1]?.d);
    } finally {
      spy.mockRestore();
    }
    // 防未使用导入（类型面：检测返回形）——同时钉住 detectEdgeJumps 可独立直调。
    const cuts: Map<string, EdgeJumpCut[]> = detectEdgeJumps([]);
    expect(cuts.size).toBe(0);
  });

  it('中间档与全量档逐字相同（箭头/中继点/端口点全在）', () => {
    const full = render({});
    const mid = render({ lod: 'mid' });
    expect(mid).toEqual(full);
  });
});
