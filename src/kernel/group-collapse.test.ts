// kernel 分组折叠（票 10）：折叠=组框存 expandedBounds+压成固定常量盒，展开=原框复原并
// 清空折叠字段；组员/边/节点数组结构共享不动；未知组/重复相位同引用 no-op；整组拖动
// expandedBounds 随动（展开不歪）；折叠组不参与 fit；命中集剔除折叠成员（节点/边）；
// 序列化折叠字段全量住 layout.groups（v1 加法、旧档读展开、坏值不设信）、semanticHash
// 恒不变；collapseShifts 为票 11 让位预留的布局字段（随档往返）。
import { describe, expect, it } from 'vitest';
import { addNode, createGraph, moveNodes } from './graph';
import { GROUP_PADDING, fitGroupToContents, groupNodes } from './group';
import {
  GROUP_COLLAPSED_HEIGHT,
  GROUP_COLLAPSED_WIDTH,
  collapseGroup,
  collapsedEdgeAnchor,
  collapsedMemberIds,
  expandGroup,
  hittableEdges,
  hittableNodes,
  isInternalCollapsedEdge,
  toggleGroupCollapse,
} from './group-collapse';
import { createNodeRegistry } from './registry';
import { hitTestEdgePath } from './reroute';
import { fromUiFormat, semanticHash, toUiFormat } from './serialize';
import type { DefSource } from './geometry';
import type { CanvasGraphState, CanvasGroup } from './types';

const src: DefSource = { registry: createNodeRegistry() };
const view = { scale: 1, offsetX: 0, offsetY: 0 };

/** a(0,0)/b(200,0) 成组 g1（框 -20,-20,400×88）；c(0,200)/d(600,0) 未分组；
 * e1 两端组内、e2 两端组外。 */
function demo(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 't', x: 0, y: 0, data: {} });
  g = addNode(g, { id: 'b', typeId: 't', x: 200, y: 0, data: {} });
  g = addNode(g, { id: 'c', typeId: 't', x: 0, y: 200, data: {} });
  g = addNode(g, { id: 'd', typeId: 't', x: 600, y: 0, data: {} });
  g = {
    ...g,
    edges: [
      { id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } },
      { id: 'e2', from: { nodeId: 'c', portId: 'out' }, to: { nodeId: 'd', portId: 'in' } },
    ],
  };
  return groupNodes(src, g, 'g1', ['a', 'b']);
}

const originalBox = {
  x: -GROUP_PADDING,
  y: -GROUP_PADDING,
  width: 360 + 2 * GROUP_PADDING,
  height: 48 + 2 * GROUP_PADDING,
};

function groupOf(graph: CanvasGraphState): CanvasGroup {
  const group = graph.groups.find((g) => g.id === 'g1');
  expect(group).toBeDefined();
  return group as CanvasGroup;
}

describe('分组折叠相位（票 10 内核纯函数）', () => {
  it('折叠：expandedBounds=原组框、组框=固定常量盒、x/y 不动；节点/边/成员集结构共享', () => {
    const g = demo();
    const collapsed = collapseGroup(g, 'g1');
    const group = groupOf(collapsed);
    expect(group.collapsed).toBe(true);
    expect(group.x).toBe(originalBox.x);
    expect(group.y).toBe(originalBox.y);
    expect(group.width).toBe(GROUP_COLLAPSED_WIDTH);
    expect(group.height).toBe(GROUP_COLLAPSED_HEIGHT);
    expect(group.expandedBounds).toEqual({
      minX: originalBox.x,
      minY: originalBox.y,
      maxX: originalBox.x + originalBox.width,
      maxY: originalBox.y + originalBox.height,
    });
    expect(group.memberIds).toEqual(['a', 'b']);
    expect(collapsed.nodes).toBe(g.nodes);
    expect(collapsed.edges).toBe(g.edges);
  });

  it('展开：原框复原并摘除 collapsed/expandedBounds/collapseShifts（不留 false 噪声）', () => {
    const collapsed = collapseGroup(demo(), 'g1');
    const expanded = expandGroup(collapsed, 'g1');
    const group = groupOf(expanded);
    expect({ x: group.x, y: group.y, width: group.width, height: group.height }).toEqual(
      originalBox,
    );
    expect(group).not.toHaveProperty('collapsed');
    expect(group).not.toHaveProperty('expandedBounds');
    expect(group).not.toHaveProperty('collapseShifts');
  });

  it('toggle 两相位往返归位；未知组/同相位重复调用=同引用 no-op（门面零快照）', () => {
    const g = demo();
    const collapsed = toggleGroupCollapse(g, 'g1');
    expect(groupOf(collapsed).collapsed).toBe(true);
    const expanded = toggleGroupCollapse(collapsed, 'g1');
    expect({ x: expanded.groups[0]!.x, y: expanded.groups[0]!.y }).toEqual({
      x: originalBox.x,
      y: originalBox.y,
    });
    expect(expanded.groups[0]!.width).toBe(originalBox.width);
    expect(collapseGroup(collapsed, 'g1')).toBe(collapsed);
    expect(expandGroup(g, 'g1')).toBe(g);
    expect(toggleGroupCollapse(g, 'ghost')).toBe(g);
  });

  it('整组拖动：组框与 expandedBounds 同步平移（展开不歪）；折叠组 fit 不参与', () => {
    const collapsed = collapseGroup(demo(), 'g1');
    const moved = moveNodes(collapsed, new Set(['a', 'b']), 10, 20);
    const group = groupOf(moved);
    expect(group.x).toBe(originalBox.x + 10);
    expect(group.y).toBe(originalBox.y + 20);
    const restored = groupOf(expandGroup(moved, 'g1'));
    const box = {
      x: restored.x,
      y: restored.y,
      width: restored.width,
      height: restored.height,
    };
    expect(box).toEqual({ ...originalBox, x: originalBox.x + 10, y: originalBox.y + 20 });
    expect(fitGroupToContents(src, collapsed, 'g1')).toBe(collapsed);
  });

  it('命中集：折叠成员退出节点/边命中；展开后复原；无折叠组=原数组引用', () => {
    const g = demo();
    expect(hittableNodes(g)).toBe(g.nodes);
    expect(hittableEdges(g)).toBe(g.edges);
    const collapsed = collapseGroup(g, 'g1');
    expect(collapsedMemberIds(collapsed.groups)).toEqual(new Set(['a', 'b']));
    expect(hittableNodes(collapsed).map((n) => n.id)).toEqual(['c', 'd']);
    expect(hittableEdges(collapsed).map((e) => e.id)).toEqual(['e2']);
    expect(hittableNodes(expandGroup(collapsed, 'g1'))).toBe(g.nodes);
  });

  it('票 21 跨组边保留：只隐藏两端同属一个折叠组的内部边；组内端锚定卡片最近边缘', () => {
    const g = demo();
    const external = {
      id: 'e3',
      from: { nodeId: 'b', portId: 'out' },
      to: { nodeId: 'c', portId: 'in' },
    };
    const withCross: CanvasGraphState = { ...g, edges: [...g.edges, external] };
    const collapsed = collapseGroup(withCross, 'g1');
    expect(hittableEdges(collapsed).map((e) => e.id)).toEqual(['e2', 'e3']);
    expect(isInternalCollapsedEdge(withCross.edges[0]!, collapsed.groups)).toBe(true);
    expect(isInternalCollapsedEdge(external, collapsed.groups)).toBe(false);
    // 卡片 x=-20,y=-20,w=220,h=64；b 的端口锚点在卡片内/右侧，向 c(600,0) 投影到右缘
    expect(collapsedEdgeAnchor(collapsed.groups, 'b', { x: 600, y: 0 })).toEqual({ x: 200, y: 0 });
    expect(collapsedEdgeAnchor(collapsed.groups, 'b', { x: -500, y: 0 })).toEqual({
      x: -20,
      y: 0,
    });
    expect(collapsedEdgeAnchor(collapsed.groups, 'b', { x: 0, y: 10 })).toEqual({ x: -20, y: 10 });
    expect(collapsedEdgeAnchor(collapsed.groups, 'c', { x: 0, y: 0 })).toBeUndefined();
    // 跨组边仍可命中：卡片边缘锚点落在 e3 路径上（渲染与命中同源）
    const anchor = collapsedEdgeAnchor(collapsed.groups, 'b', { x: 80, y: 224 })!;
    const hit = hitTestEdgePath(
      view,
      { graph: collapsed, viewport: view, registry: src.registry, subgraphs: [] },
      anchor,
    );
    expect(hit?.edgeId).toBe('e3');
    expect(hittableEdges(expandGroup(collapsed, 'g1')).map((e) => e.id)).toEqual([
      'e1',
      'e2',
      'e3',
    ]);
  });

  it('票 21 两个折叠组之间的边保留（跨组，不属同一内部组）', () => {
    const g = demo();
    const grouped = groupNodes(src, g, 'g2', ['c', 'd']);
    const cross = {
      id: 'e4',
      from: { nodeId: 'b', portId: 'out' },
      to: { nodeId: 'c', portId: 'in' },
    };
    const withCross: CanvasGraphState = { ...grouped, edges: [...grouped.edges, cross] };
    const both = collapseGroup(collapseGroup(withCross, 'g1'), 'g2');
    expect(hittableEdges(both).map((e) => e.id)).toEqual(['e4']);
  });
});

describe('分组折叠序列化（票 10 布局半边投宿）', () => {
  it('toUiFormat：折叠字段进 layout.groups；semantic 半边无组；semanticHash 恒不变', () => {
    const g = demo();
    const before = semanticHash(toUiFormat(g, view));
    const collapsed = collapseGroup(g, 'g1');
    const ui = toUiFormat(collapsed, view);
    const entry = ui.layout.groups?.[0];
    expect(entry?.collapsed).toBe(true);
    expect(entry?.expandedBounds).toBeDefined();
    expect(entry?.width).toBe(GROUP_COLLAPSED_WIDTH);
    expect(ui.semantic).not.toHaveProperty('groups');
    expect(semanticHash(ui)).toBe(before);
    const expandedUi = toUiFormat(expandGroup(collapsed, 'g1'), view);
    expect(expandedUi.layout.groups?.[0]).not.toHaveProperty('collapsed');
    expect(semanticHash(expandedUi)).toBe(before);
  });

  it('往返复原：折叠态/expandedBounds/collapseShifts（票 11 让位记录）随档回读', () => {
    const collapsed = collapseGroup(demo(), 'g1');
    const withShifts: CanvasGraphState = {
      ...collapsed,
      groups: collapsed.groups.map((group) => ({
        ...group,
        collapseShifts: { c: { x: 28, y: 0 }, ghost: { x: 1, y: 2 } },
      })),
    };
    const revived = groupOf(fromUiFormat(toUiFormat(withShifts, view)));
    expect(revived.collapsed).toBe(true);
    expect(revived.expandedBounds).toEqual(groupOf(collapsed).expandedBounds);
    expect(revived.collapseShifts).toEqual({ c: { x: 28, y: 0 } }); // 死 id 剔除
  });

  it('旧档兼容+坏值不设信：无折叠键读展开；collapsed 无有效 bounds/坏值=展开', () => {
    const ui = toUiFormat(demo(), view);
    expect(fromUiFormat(ui).groups[0]).not.toHaveProperty('collapsed');
    const tainted = toUiFormat(collapseGroup(demo(), 'g1'), view);
    tainted.layout.groups![0] = {
      ...tainted.layout.groups![0]!,
      expandedBounds: { minX: 0, minY: 0, maxX: 'bad', maxY: 1 } as never,
    };
    expect(fromUiFormat(tainted).groups[0]).not.toHaveProperty('collapsed');
    const missing = toUiFormat(collapseGroup(demo(), 'g1'), view);
    delete missing.layout.groups![0]!.expandedBounds;
    expect(fromUiFormat(missing).groups[0]).not.toHaveProperty('collapsed');
  });
});
