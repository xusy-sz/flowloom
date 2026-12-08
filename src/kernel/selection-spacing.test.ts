// kernel 选区机 × 组框吸附（票 09）：候选场携带组框表，整组拖动按组框（而非成员
// 内容并集）对齐；部分成员拖动不用组框（组框不动，用它会错位）。纯 world 注入，
// 期望值为手算字面量。
import { describe, expect, it } from 'vitest';
import { addNode, createGraph } from './graph';
import { groupNodes } from './group';
import { nodeRect } from './geometry';
import { resolveSnapOptions } from './snap';
import type { SnapArena, SnapGroupFrame } from './snap';
import { initialSelectionMachineState, reduceSelectionEvent } from './selection';
import { createNodeRegistry } from './registry';
import type { CanvasGraphState, CanvasViewport, KernelInputEvent } from './types';

const v0: CanvasViewport = { scale: 1, offsetX: 0, offsetY: 0 };
const registry = createNodeRegistry();
const src = { registry };

/** a(0,0)/b(200,0) 成组 g1（组框 -20..380 × -20..68），c 在 (392,100) 当候选。 */
function groupedGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  graph = addNode(graph, { id: 'c', typeId: 't', x: 392, y: 100, data: {} });
  return groupNodes(src, graph, 'g1', ['a', 'b']);
}

/** 组框表（渲染层从 graph.groups 搬运——c 不在组内）。 */
function framesOf(graph: CanvasGraphState): SnapGroupFrame[] {
  return graph.groups.map((group) => ({
    id: group.id,
    memberIds: group.memberIds,
    x: group.x,
    y: group.y,
    width: group.width,
    height: group.height,
  }));
}

/** 候选场只含 c（渲染层已剔除移动 id）；组框表全量。 */
function arenaOf(graph: CanvasGraphState): SnapArena {
  const c = graph.nodes.find((node) => node.id === 'c')!;
  return {
    options: resolveSnapOptions(true)!,
    candidates: [{ id: 'c', ...nodeRect(src, c) }],
    groups: framesOf(graph),
  };
}

interface Fed {
  graph: CanvasGraphState;
  guides: string[];
}

/** 喂 down→move 两事件（选区机纯函数——无 DOM）。 */
function dragBy(start: { x: number; y: number }, dx: number): Fed {
  const graph = groupedGraph();
  const arena = arenaOf(graph);
  const down: KernelInputEvent = {
    type: 'pointer-down',
    x: start.x,
    y: start.y,
    button: 0,
    modifiers: [],
  };
  const move: KernelInputEvent = {
    type: 'pointer-move',
    x: start.x + dx,
    y: start.y,
    modifiers: [],
  };
  const world = { graph, viewport: v0, registry, snap: arena };
  const downed = reduceSelectionEvent(initialSelectionMachineState(), world, down);
  const moved = reduceSelectionEvent(downed.state, { ...world, graph: downed.graph }, move);
  const guides = (moved.guides ?? []).map((guide) =>
    guide.kind === 'alignment' ? `${guide.axis}:${guide.position}` : `spacing:${guide.distance}`,
  );
  return { graph: moved.graph, guides };
}

function nodeX(graph: CanvasGraphState, id: string): number | undefined {
  return graph.nodes.find((node) => node.id === id)?.x;
}

describe('选区机 × 组框吸附（票 09）', () => {
  it('整组拖动按组框右缘吸附：修正 +2（内容并集要 +22 在阈值外）', () => {
    // 组框右缘 raw=390，候选左缘 392 → +2；成员内容右缘 raw=370 → 内容锚点差 22。
    const fed = dragBy({ x: 180, y: 10 }, 10);
    expect(nodeX(fed.graph, 'a')).toBe(12);
    expect(nodeX(fed.graph, 'b')).toBe(212);
    expect(fed.graph.groups[0]).toMatchObject({ x: -8, width: 400 });
    expect(fed.guides).toEqual(['vertical:392']);
  });

  it('部分成员拖动不用组框：a 精确跟手、无参考线（组框不动）', () => {
    const fed = dragBy({ x: 80, y: 24 }, 10);
    expect(nodeX(fed.graph, 'a')).toBe(10);
    expect(fed.graph.groups[0]).toMatchObject({ x: -20, width: 400 });
    expect(fed.guides).toEqual([]);
  });
});
