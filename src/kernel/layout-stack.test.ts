// kernel 局部重码一列（票 16）：stackNodes 纯函数缝——名单序即列序（绝不按图数组
// 序）、首节点落 {left?,top?} 锚点、其后 x 恒同点 y 递进（前驱实际高+纵向间隙）、
// 死 id 跳过/重复去重保首见、no-op 同引用、名单外节点与全部 reroute 零变化、组框
// 随动。尺寸经 DefSource 派生（widget 行/折叠高同一份 nodeSize）。
import { describe, expect, it } from 'vitest';
import { GROUP_PADDING, groupNodes } from './index';
import { AUTO_LAYOUT_GAP_Y, stackNodes } from './layout';
import type { DefSource } from './geometry';
import type { CanvasEdge, CanvasGraphState, CanvasNode } from './types';
import { createNodeRegistry } from './registry';

const src: DefSource = { registry: createNodeRegistry() };

const W = 160;
const H = 48;
const GAP = AUTO_LAYOUT_GAP_Y;

function node(id: string, x: number, y: number): CanvasNode {
  return { id, typeId: 'step', x, y, data: {} };
}

function edge(id: string, from: string, to: string): CanvasEdge {
  return { id, from: { nodeId: from, portId: 'out' }, to: { nodeId: to, portId: 'in' } };
}

function graphOf(nodes: CanvasNode[], edges: CanvasEdge[] = []): CanvasGraphState {
  return { nodes, edges, groups: [], subgraphs: [] };
}

function at(graph: CanvasGraphState, id: string): CanvasNode {
  const found = graph.nodes.find((n) => n.id === id);
  expect(found).toBeDefined();
  return found!;
}

describe('stackNodes（票 16：名单序即列序）', () => {
  it('名单序与图数组序相反时仍按名单：a 首 b 次 c 末（图数组序 c,b,a 不动）', () => {
    const g = graphOf([node('c', 50, 400), node('b', 0, 200), node('a', 10, 10)]);
    const out = stackNodes(src, g, ['a', 'b', 'c']);
    expect(out.nodes.map((n) => n.id)).toEqual(['c', 'b', 'a']); // 图数组序原样
    expect(at(out, 'a')).toMatchObject({ x: 10, y: 10 }); // 首节点原地锚
    expect(at(out, 'b')).toMatchObject({ x: 10, y: 10 + H + GAP });
    expect(at(out, 'c')).toMatchObject({ x: 10, y: 10 + 2 * (H + GAP) });
  });

  it('x 全员同点（缺省=首节点当前 x）：散乱 x 收成一列', () => {
    const g = graphOf([node('a', 100, 0), node('b', 0, 200), node('c', 50, 400)]);
    const out = stackNodes(src, g, ['a', 'b', 'c']);
    for (const id of ['a', 'b', 'c']) expect(at(out, id).x).toBe(100);
  });

  it('y 严格递增：间距=前驱实际高+80（widget 行 76 与折叠 32 各一例）', () => {
    const widgetSrc: DefSource = {
      registry: createNodeRegistry([
        {
          typeId: 'step',
          label: '步骤',
          inputs: [{ portId: 'in', label: '入' }],
          outputs: [],
          widgets: [{ name: 'flag', kind: 'boolean', label: '开关' }],
        },
      ]),
    };
    const w = graphOf([node('a', 0, 0), node('b', 0, 500)]);
    const widgetOut = stackNodes(widgetSrc, w, ['a', 'b']);
    expect(at(widgetOut, 'b').y).toBe(76 + GAP); // 高=max(48,24+20+24+8)=76
    const collapsed = graphOf([{ ...node('a', 0, 0), collapsed: true }, node('b', 0, 500)]);
    const collapsedOut = stackNodes(src, collapsed, ['a', 'b']);
    expect(at(collapsedOut, 'b').y).toBe(32 + GAP);
  });

  it('{top,left} 锚生效且首节点跟着挪：整列平移到给定点', () => {
    const g = graphOf([node('a', 5, 5), node('b', 300, 300)]);
    const out = stackNodes(src, g, ['a', 'b'], { top: 500, left: 300 });
    expect(at(out, 'a')).toMatchObject({ x: 300, y: 500 });
    expect(at(out, 'b')).toMatchObject({ x: 300, y: 500 + H + GAP });
  });

  it('死 id 跳过：名单含幽灵 id 不抛错，活节点照名单序收列', () => {
    const g = graphOf([node('a', 0, 0), node('b', 0, 500)]);
    const out = stackNodes(src, g, ['a', 'ghost', 'b']);
    expect(at(out, 'b')).toMatchObject({ x: 0, y: H + GAP });
    const allDead = stackNodes(src, g, ['ghost']);
    expect(allDead).toBe(g);
  });

  it('重复 id 去重保首见：b,a,b 按 b 首、a 次（图数组序 a,b 不干预）', () => {
    const g = graphOf([node('a', 5, 300), node('b', 0, 0)]);
    const out = stackNodes(src, g, ['b', 'a', 'b']);
    expect(at(out, 'b')).toMatchObject({ x: 0, y: 0 });
    expect(at(out, 'a')).toMatchObject({ x: 0, y: H + GAP });
  });

  it('no-op 同引用：全在目标位/空名单/单枚无 options', () => {
    const column = graphOf([node('a', 0, 0), node('b', 0, H + GAP)]);
    expect(stackNodes(src, column, ['a', 'b'])).toBe(column);
    expect(stackNodes(src, column, [])).toBe(column);
    expect(stackNodes(src, column, [], { top: 500 })).toBe(column);
    expect(stackNodes(src, column, ['a'])).toBe(column);
    expect(stackNodes(src, column, ['a'], { top: 500 })).not.toBe(column); // 有锚且实动
  });

  it('名单外节点原引用不变、全部 reroute 零变化（不清点）', () => {
    const dotted = {
      ...edge('l1', 'a', 'b'),
      reroutes: [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
    };
    const g = graphOf(
      [node('a', 0, 0), node('b', 200, 200), node('z', 900, 900)],
      [dotted, edge('l2', 'b', 'z')],
    );
    const out = stackNodes(src, g, ['a', 'b']);
    expect(out.nodes.find((n) => n.id === 'z')).toBe(g.nodes[2]);
    expect(out.edges[0]).toBe(g.edges[0]);
    expect(out.edges[0]!.reroutes).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]);
    expect(out.edges[1]).toBe(g.edges[1]);
  });

  it('组框随动：列收拢后组框回贴合成员包围盒+padding', () => {
    const grouped = groupNodes(src, graphOf([node('a', 0, 0), node('b', 300, 500)]), 'g', [
      'a',
      'b',
    ]);
    const out = stackNodes(src, grouped, ['a', 'b']);
    expect(out.groups[0]).toMatchObject({
      x: -GROUP_PADDING,
      y: -GROUP_PADDING,
      width: W + 2 * GROUP_PADDING,
      height: 2 * H + GAP + 2 * GROUP_PADDING,
    });
  });
});
