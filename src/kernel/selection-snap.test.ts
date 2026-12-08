// kernel 选区机 × 吸附（票 08）：拖动帧写图前并入 dx/dy、修正量跨帧释放、
// Alt 临时关吸附、只读零写图——纯 world 注入（候选场由渲染层剔除后喂入）。
import { describe, expect, it } from 'vitest';
import { addNode, createGraph } from './graph';
import { resolveSnapOptions } from './snap';
import type { SnapArena } from './snap';
import { initialSelectionMachineState, reduceSelectionEvent } from './selection';
import type { SelectionMachineState } from './selection';
import { createNodeRegistry } from './registry';
import type { CanvasGraphState, CanvasViewport, KernelInputEvent, ModifierKey } from './types';
import { nodeRect } from './geometry';

const noMod: ModifierKey[] = [];
const alt: ModifierKey[] = ['alt'];
const v0: CanvasViewport = { scale: 1, offsetX: 0, offsetY: 0 };
const src = { registry: createNodeRegistry() };

/** a(0,0)/b(400,0)，均 160×48；候选场只含 b（渲染层已剔除移动节点）。 */
function demoGraph(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 400, y: 0, data: {} });
  return g;
}

const arena: SnapArena = {
  options: resolveSnapOptions(true)!,
  candidates: [nodeRect(src, demoGraph().nodes[1]!)],
};

interface Fed {
  state: SelectionMachineState;
  graph: CanvasGraphState;
  commits: number;
  guides: string[];
  lastGuides: string[];
}

/** 顺序喂事件；guides 收集每步参考线（lastGuides=末事件帧——清空语义断言面）。 */
function feed(events: KernelInputEvent[], snap: SnapArena | undefined = arena): Fed {
  let state = initialSelectionMachineState();
  let graph = demoGraph();
  let commits = 0;
  const guides: string[] = [];
  let lastGuides: string[] = [];
  for (const event of events) {
    const result = reduceSelectionEvent(
      state,
      { graph, viewport: v0, registry: src.registry, snap },
      event,
    );
    state = result.state;
    graph = result.graph;
    if (result.commit) commits += 1;
    lastGuides = [];
    for (const guide of result.guides ?? []) {
      if (guide.kind !== 'alignment') continue;
      const label = `${guide.axis}:${guide.position}`;
      guides.push(label);
      lastGuides.push(label);
    }
  }
  return { state, graph, commits, guides, lastGuides };
}

const downA: KernelInputEvent = { type: 'pointer-down', x: 80, y: 24, button: 0, modifiers: noMod };
const move = (x: number, y: number, modifiers: ModifierKey[] = noMod): KernelInputEvent => ({
  type: 'pointer-move',
  x,
  y,
  modifiers,
});
const up: KernelInputEvent = { type: 'pointer-up', x: 0, y: 0, modifiers: noMod };

describe('选区拖动吸附（票 08）', () => {
  it('吸附位移写进图后再落账：a 右缘贴 b 左缘，参考线报 400', () => {
    const result = feed([downA, move(312, 24)]);
    expect(result.graph.nodes[0]).toMatchObject({ x: 240, y: 0 });
    expect(result.guides).toEqual(['vertical:400', 'horizontal:0']);
    expect(result.commits).toBe(0);
  });

  it('修正量跨帧释放：离开阈值后节点回到原始拖距（不是累积 8px 偏移）', () => {
    const result = feed([downA, move(312, 24), move(332, 24)]);
    expect(result.graph.nodes[0]).toMatchObject({ x: 252, y: 0 });
    expect(result.lastGuides).not.toContain('vertical:400');
  });

  it('Alt 移动帧临时关吸附：精确跟手；松开后下一帧恢复吸附', () => {
    const altResult = feed([downA, move(312, 24, alt)]);
    expect(altResult.graph.nodes[0]).toMatchObject({ x: 232, y: 0 });
    expect(altResult.guides).toEqual([]);

    const resumed = feed([downA, move(312, 24, alt), move(332, 24)]);
    // 原始拖距 252，右缘 412 距 b 左缘 400 为 12>8 不吸附；修正量已在上一帧归零。
    expect(resumed.graph.nodes[0]).toMatchObject({ x: 252, y: 0 });
  });

  it('松开恰一张快照；手势结束参考线清空', () => {
    const result = feed([downA, move(312, 24), up]);
    expect(result.commits).toBe(1);
    expect(result.lastGuides).toEqual([]);
    expect(result.state.gesture.kind).toBe('idle');
  });

  it('只读姿态：拖动零图写、零参考线、零快照', () => {
    let state = initialSelectionMachineState();
    let graph = demoGraph();
    const readOnlyResult = reduceSelectionEvent(
      state,
      { graph, viewport: v0, registry: src.registry, snap: arena, readOnly: true },
      downA,
    );
    state = readOnlyResult.state;
    graph = readOnlyResult.graph;
    const moved = reduceSelectionEvent(
      state,
      { graph, viewport: v0, registry: src.registry, snap: arena, readOnly: true },
      move(312, 24),
    );
    expect(moved.graph).toBe(graph);
    expect(moved.guides).toBeUndefined();
    expect(moved.commit).toBe(false);
  });
});
