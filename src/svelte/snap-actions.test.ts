// 吸附候选场（票 08，复核 P0）：候选只取可命中节点——折叠组的隐藏成员不吸引吸附
// （它们没有挂载面，吸附到看不见的边会让拖动凭空跳）；无折叠组时候选集零变化。
import { describe, expect, it } from 'vitest';
import { collapseGroup, createNodeRegistry, groupNodes } from '../kernel/index';
import type { CanvasGraphState, CanvasViewport } from '../kernel/index';
import { SnapActions } from './snap-actions';

const viewport: CanvasViewport = { scale: 1, offsetX: 0, offsetY: 0 };

/** a(0,0)/b(200,0) 成组 g1；mover(600,0) 组外。 */
function groupedGraph(): CanvasGraphState {
  const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
  const base: CanvasGraphState = {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      { id: 'mover', typeId: 'step', x: 600, y: 0, data: {} },
    ],
    edges: [],
    groups: [],
    subgraphs: [],
  };
  return groupNodes({ registry }, base, 'g1', ['a', 'b']);
}

function candidateIds(graph: CanvasGraphState): string[] {
  const actions = new SnapActions(() => undefined);
  actions.setOptions(true);
  const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
  const arena = actions.arena(graph, viewport, { registry }, new Set<string>());
  return (arena?.candidates ?? []).map((candidate) => candidate.id ?? '');
}

describe('SnapActions.arena 候选场（票 08）', () => {
  it('无折叠组：全部未移动节点都是候选', () => {
    expect(candidateIds(groupedGraph())).toEqual(['a', 'b', 'mover']);
  });

  it('折叠组：隐藏成员不进候选（mover 仍是唯一可吸附目标）', () => {
    const collapsed = collapseGroup(groupedGraph(), 'g1');
    expect(candidateIds(collapsed)).toEqual(['mover']);
  });

  it('展开复原后候选回归（折叠只是视图相位，不污染吸附面）', () => {
    const graph = groupedGraph();
    const collapsed = collapseGroup(graph, 'g1');
    expect(candidateIds(collapsed)).toEqual(['mover']);
    const reopened = { ...collapsed, groups: graph.groups };
    expect(candidateIds(reopened)).toEqual(['a', 'b', 'mover']);
  });
});
