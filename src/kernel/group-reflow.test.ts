// kernel 分组折叠让位（票 11）：折叠相位按压缩盒收缩——同排右侧后继左移、同列下方
// 后继上移（展开相位再右移/下移还原），保持原间距；28px 行/列容差；新重叠放弃该轴、
// 另一轴照动；锁定外部节点不被推动（并作同轴屏障）；展开从压缩相位反解，手动移动过
// 的节点保留新位置；让位记录住布局半边随档往返，semanticHash 恒不变。
import { describe, expect, it } from 'vitest';
import { addNode, createGraph, moveNodes } from './graph';
import { GROUP_PADDING, groupNodes } from './group';
import { GROUP_COLLAPSED_HEIGHT, GROUP_COLLAPSED_WIDTH } from './group-collapse';
import { collapseGroupLayout } from './group-reflow';
import { createNodeRegistry } from './registry';
import { fromUiFormat, semanticHash, toUiFormat } from './serialize';
import type { DefSource } from './geometry';
import type { CanvasGraphState } from './types';

const src: DefSource = { registry: createNodeRegistry() };
const opts = { source: src };

/** a(0,0)/b(200,0) 成组 g1（框 -20,-20,400×88）；其余节点由测试追加。 */
function base(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  return groupNodes(src, g, 'g1', ['a', 'b']);
}

function withNodes(graph: CanvasGraphState, nodes: CanvasGraphState['nodes']): CanvasGraphState {
  return { ...graph, nodes: [...graph.nodes, ...nodes] };
}

function nodeOf(graph: CanvasGraphState, id: string) {
  const node = graph.nodes.find((n) => n.id === id);
  expect(node).toBeDefined();
  return node as CanvasGraphState['nodes'][number];
}

function groupOf(graph: CanvasGraphState) {
  const group = graph.groups.find((g) => g.id === 'g1');
  expect(group).toBeDefined();
  return group as CanvasGraphState['groups'][number];
}

/** 展开框（默认组）右缘 380、下缘 68；压缩盒右缘 200、下缘 44。 */
const EXPANDED_RIGHT = -GROUP_PADDING + 360 + 2 * GROUP_PADDING;
const EXPANDED_BOTTOM = -GROUP_PADDING + 48 + 2 * GROUP_PADDING;

describe('collapseGroupLayout 折叠相位（票 11）', () => {
  it('同排右侧左移、同列下方上移、远离节点不动；保持原间距并记录让位锚点', () => {
    const g = withNodes(base(), [
      { id: 'c', typeId: 't', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 't', x: 0, y: 200, data: {} },
      { id: 'e', typeId: 't', x: 1000, y: 600, data: {} },
    ]);
    const beforeGapX = nodeOf(g, 'c').x - EXPANDED_RIGHT;
    const beforeGapY = nodeOf(g, 'd').y - EXPANDED_BOTTOM;
    const { graph, movedIds } = collapseGroupLayout(g, 'g1', opts);
    expect(movedIds).toEqual(['c', 'd']);
    expect(nodeOf(graph, 'c')).toMatchObject({ x: 600 - 180, y: 0 });
    expect(nodeOf(graph, 'd')).toMatchObject({ x: 0, y: 200 - 24 });
    expect(nodeOf(graph, 'e')).toMatchObject({ x: 1000, y: 600 });
    // 原间距：节点到展开框右/下缘的距离 = 到压缩盒右/下缘的距离。
    expect(nodeOf(graph, 'c').x - (GROUP_PADDING * -1 + GROUP_COLLAPSED_WIDTH)).toBe(beforeGapX);
    expect(nodeOf(graph, 'd').y - (GROUP_PADDING * -1 + GROUP_COLLAPSED_HEIGHT)).toBe(beforeGapY);
    expect(groupOf(graph).collapsed).toBe(true);
    expect(groupOf(graph).collapseShifts).toEqual({
      c: { x: 600, y: 0 },
      d: { x: 0, y: 200 },
    });
  });

  it('28px 行容差：恰好 28 移动、29 不动', () => {
    const g = withNodes(base(), [
      { id: 'near', typeId: 't', x: 600, y: -GROUP_PADDING + 28, data: {} },
      { id: 'far', typeId: 't', x: 900, y: -GROUP_PADDING + 29, data: {} },
    ]);
    const { graph, movedIds } = collapseGroupLayout(g, 'g1', opts);
    expect(movedIds).toEqual(['near']);
    expect(nodeOf(graph, 'near').x).toBe(420);
    expect(nodeOf(graph, 'far')).toMatchObject({ x: 900, y: -GROUP_PADDING + 29 });
  });

  it('折叠可逆：展开按压缩相位反解并复原组框；无位移不再记录', () => {
    const g = withNodes(base(), [
      { id: 'c', typeId: 't', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 't', x: 0, y: 200, data: {} },
    ]);
    const collapsed = collapseGroupLayout(g, 'g1', opts).graph;
    const { graph, movedIds } = collapseGroupLayout(collapsed, 'g1', opts);
    expect(movedIds).toEqual(['c', 'd']);
    expect(nodeOf(graph, 'c')).toMatchObject({ x: 600, y: 0 });
    expect(nodeOf(graph, 'd')).toMatchObject({ x: 0, y: 200 });
    expect(groupOf(graph)).not.toHaveProperty('collapsed');
    expect(groupOf(graph)).not.toHaveProperty('collapseShifts');
    expect(groupOf(graph)).toMatchObject({
      x: -GROUP_PADDING,
      y: -GROUP_PADDING,
      width: 400,
      height: 88,
    });
  });

  it('折叠后手动移动的节点：展开保留新位置；未动的仍复原', () => {
    const g = withNodes(base(), [
      { id: 'c', typeId: 't', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 't', x: 0, y: 200, data: {} },
    ]);
    const collapsed = collapseGroupLayout(g, 'g1', opts).graph;
    const dragged = moveNodes(collapsed, new Set(['c']), 50, 30);
    const { graph, movedIds } = collapseGroupLayout(dragged, 'g1', opts);
    expect(movedIds).toEqual(['d']);
    expect(nodeOf(graph, 'c')).toMatchObject({ x: 470, y: 30 });
    expect(nodeOf(graph, 'd')).toMatchObject({ x: 0, y: 200 });
  });

  it('新重叠放弃该轴：右侧被挡则只下方移动（另一轴照动）', () => {
    const g = withNodes(base(), [
      { id: 'c', typeId: 't', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 't', x: 0, y: 200, data: {} },
      // y=9 超出 28px 行容差（不是候选），但矩形与 c 目标位重叠——只挡 x 轴。
      { id: 'blocker', typeId: 't', x: 400, y: 9, data: {} },
    ]);
    const { graph, movedIds } = collapseGroupLayout(g, 'g1', opts);
    expect(movedIds).toEqual(['d']);
    expect(nodeOf(graph, 'c')).toMatchObject({ x: 600, y: 0 });
    expect(nodeOf(graph, 'blocker')).toMatchObject({ x: 400, y: 9 });
    expect(nodeOf(graph, 'd')).toMatchObject({ x: 0, y: 176 });
  });

  it('锁定外部节点不被推动，并作同轴屏障（其后继也停）', () => {
    const g = withNodes(base(), [
      { id: 'c', typeId: 't', x: 600, y: 0, data: {} },
      { id: 'locked', typeId: 't', x: 900, y: 0, data: {} },
    ]);
    const next = collapseGroupLayout(g, 'g1', {
      source: src,
      locks: { ids: new Set(['locked']) },
    });
    expect(next.movedIds).toEqual(['c']);
    expect(nodeOf(next.graph, 'c')).toMatchObject({ x: 420, y: 0 });
    expect(nodeOf(next.graph, 'locked')).toMatchObject({ x: 900, y: 0 });
    const expanded = collapseGroupLayout(next.graph, 'g1', {
      source: src,
      locks: { ids: new Set(['locked']) },
    }).graph;
    expect(nodeOf(expanded, 'c')).toMatchObject({ x: 600, y: 0 });
  });

  it('压缩盒更大时同排后继右移（signed 位移）——小分组折叠不遮挡邻居', () => {
    let g = createGraph();
    g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
    g = groupNodes(src, g, 'g1', ['a']); // 框 -20,-20,200×88：宽 < 220
    g = withNodes(g, [{ id: 'c', typeId: 't', x: 300, y: 0, data: {} }]);
    const { graph, movedIds } = collapseGroupLayout(g, 'g1', opts);
    expect(movedIds).toEqual(['c']);
    expect(nodeOf(graph, 'c').x).toBe(320);
    expect(nodeOf(graph, 'c').x - (GROUP_PADDING * -1 + GROUP_COLLAPSED_WIDTH)).toBe(
      300 - (GROUP_PADDING * -1 + 200),
    );
  });
});

describe('collapseGroupLayout 无操作、他组与序列化（票 11）', () => {
  it('未知组同引用 no-op；movedIds 为空', () => {
    const g = base();
    const result = collapseGroupLayout(g, 'ghost', opts);
    expect(result.graph).toBe(g);
    expect(result.movedIds).toEqual([]);
  });

  it('他组成员按普通节点移动（不当整组推）：仅同排成员动，组框不随动', () => {
    let g = withNodes(base(), [
      { id: 'p', typeId: 't', x: 600, y: 0, data: {} },
      { id: 'q', typeId: 't', x: 600, y: 300, data: {} },
    ]);
    g = groupNodes(src, g, 'g2', ['p', 'q']);
    const g2Before = { ...g.groups.find((group) => group.id === 'g2')! };
    const { graph, movedIds } = collapseGroupLayout(g, 'g1', opts);
    expect(movedIds).toEqual(['p']);
    expect(nodeOf(graph, 'p').x).toBe(420);
    expect(nodeOf(graph, 'q')).toMatchObject({ x: 600, y: 300 });
    expect(graph.groups.find((group) => group.id === 'g2')).toEqual(g2Before);
  });

  it('序列化往返：让位锚点住 layout.groups、semanticHash 不变、回读后展开仍复原', () => {
    const g = withNodes(base(), [
      { id: 'c', typeId: 't', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 't', x: 0, y: 200, data: {} },
    ]);
    const hash = semanticHash(toUiFormat(g, { scale: 1, offsetX: 0, offsetY: 0 }));
    const collapsed = collapseGroupLayout(g, 'g1', opts).graph;
    const ui = toUiFormat(collapsed, { scale: 1, offsetX: 0, offsetY: 0 });
    expect(ui.layout.groups?.[0]?.collapseShifts).toEqual({
      c: { x: 600, y: 0 },
      d: { x: 0, y: 200 },
    });
    expect(ui.semantic).not.toHaveProperty('groups');
    expect(semanticHash(ui)).toBe(hash);
    const revived = fromUiFormat(ui);
    expect(groupOf(revived).collapseShifts).toEqual({ c: { x: 600, y: 0 }, d: { x: 0, y: 200 } });
    const expanded = collapseGroupLayout(revived, 'g1', opts).graph;
    expect(nodeOf(expanded, 'c')).toMatchObject({ x: 600, y: 0 });
    expect(nodeOf(expanded, 'd')).toMatchObject({ x: 0, y: 200 });
  });
});
