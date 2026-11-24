// 流式增量布局验收（票 16，吃票 10 §6）：1000 节点 / 100 批 × 10 混合高度节点，经
// 公共门 applyExternal 的 below 串列流式追加——三条不变量：既有节点坐标零变化、
// reroute 零清空、快照栈零增长（外部摄入恒不占历史格）。混合高度=词表派生（plain
// 48 / widget 行 76 / 双端口行 64），below 的 y 从锚实际高算，与 nodeSize 同源。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasNode } from '../kernel/types';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller';

/** 三种派生高度的词表（票 16 时点 content 档尚不存在——混合高度只覆盖普通/
 * widget 行/端口行；票 11 落地后在批量里补 content 型）。 */
function streamRegistry() {
  return createNodeRegistry([
    { typeId: 'plain', label: '普通', inputs: [], outputs: [] },
    {
      typeId: 'widget',
      label: '控件',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [],
      widgets: [{ name: 'flag', kind: 'boolean', label: '开关' }],
    },
    {
      typeId: 'ports',
      label: '双端口',
      inputs: [
        { portId: 'in1', label: '入一' },
        { portId: 'in2', label: '入二' },
      ],
      outputs: [
        { portId: 'out1', label: '出一' },
        { portId: 'out2', label: '出二' },
      ],
    },
  ]);
}

const HEIGHT: Record<string, number> = { plain: 48, widget: 76, ports: 64 };
const TYPE_CYCLE = ['plain', 'widget', 'ports'] as const;
const BATCHES = 100;
const PER_BATCH = 10;
const COLUMN_X = 400;

function seedNode(id: string, x: number, y: number): CanvasNode {
  return { id, typeId: 'plain', x, y, data: {} };
}

function initialGraph() {
  return {
    nodes: [seedNode('seed', 100, 100), seedNode('seed2', 700, 700)],
    edges: [
      {
        id: 'l1',
        from: { nodeId: 'seed', portId: 'out' },
        to: { nodeId: 'seed2', portId: 'in' },
        reroutes: [{ x: 300, y: 400 }],
      },
    ],
    groups: [],
    subgraphs: [],
  };
}

/** 逐批校验：本批之前已存在的节点坐标全等（按 id 比对）。 */
function assertExistingFrozen(
  controller: CanvasController,
  before: ReadonlyMap<string, readonly [number, number]>,
) {
  for (const node of controller.getState().nodes) {
    const pair = before.get(node.id);
    if (pair !== undefined) expect([node.x, node.y]).toEqual(pair);
  }
}

describe('流式追加不重排（票 16 验收面：1000 节点 / 100 批 × 10 混合高度）', () => {
  it('既有坐标零变化、reroute 零清空、快照栈零增长；below 链吃实际高', () => {
    const controller = createCanvasController({
      registry: streamRegistry(),
      initialGraph: initialGraph(),
    });
    controller.moveNode('seed2', 800, 800); // 用户操作：留一张历史格供「栈长不变」判据
    const seedPos = controller.getState().nodes.map((n) => [n.id, [n.x, n.y]] as const);
    const frozen = new Map<string, readonly [number, number]>();
    for (const [id, pos] of seedPos) frozen.set(id, pos);
    const rerouteBefore = controller.getState().edges[0]!.reroutes;
    let lastId = 'seed';
    for (let batch = 0; batch < BATCHES; batch++) {
      const upsert = Array.from({ length: PER_BATCH }, (_, k) => {
        const seq = batch * PER_BATCH + k;
        const typeId = TYPE_CYCLE[seq % TYPE_CYCLE.length]!;
        const id = `n${seq}`;
        const entry = { id, typeId, below: lastId, x: COLUMN_X };
        lastId = id;
        return entry;
      });
      controller.applyExternal({ nodes: { upsert } });
      assertExistingFrozen(controller, frozen);
      for (const n of controller.getState().nodes) frozen.set(n.id, [n.x, n.y]);
    }
    // 三条不变量之一二：既有坐标零变化（上面逐批已钉）与 reroute 零清空
    const state = controller.getState();
    expect(state.nodes).toHaveLength(2 + BATCHES * PER_BATCH);
    expect(state.edges[0]!.reroutes).toEqual(rerouteBefore);
    expect(state.edges[0]!.reroutes).toEqual([{ x: 300, y: 400 }]);
    // below 链精确落点：每枚图坐标 y=前驱 y+前驱实际高+80，x=宿主覆写列左缘
    let y = 100 + HEIGHT.plain! + 80; // 锚 seed 底 + AUTO_LAYOUT_GAP_Y
    for (let seq = 0; seq < BATCHES * PER_BATCH; seq++) {
      const node = state.nodes.find((n) => n.id === `n${seq}`)!;
      expect(node.x).toBe(COLUMN_X);
      expect(node.y).toBe(y);
      y += HEIGHT[TYPE_CYCLE[seq % TYPE_CYCLE.length]!]! + 80;
    }
    // 三条不变量之三：快照栈零增长——恰一张用户快照；undo 一次到底且外部节点恒存活
    expect(controller.canUndo()).toBe(true);
    expect(controller.undo()).toBe(true);
    expect(controller.canUndo()).toBe(false);
    const undone = controller.getState();
    expect(undone.nodes).toHaveLength(2 + BATCHES * PER_BATCH);
    expect(undone.nodes.find((n) => n.id === 'seed2')).toMatchObject({ x: 700, y: 700 });
    expect(undone.edges[0]!.reroutes).toEqual([{ x: 300, y: 400 }]);
  });
});
