// kernel 间距几何（票 07）：distributeWithGap=固定 gap 的链式落位（与 distributeNodes
// 同一份分布几何——首节点轴位不动、逐位吃派生尺寸+gap）；dragGapSegment=拖动一段
// 间隙时前缀不动、后缀整体平移（后续各段间隙原样）。手算样例钉死轴向/推移次序/
// 均分同源（与 distributeNodes 结果对账），不测私有分解。
import { describe, expect, it } from 'vitest';
import { distributeNodes } from './layout';
import { dragGapSegment, distributeWithGap, gapBetween } from './gap-layout';
import { createNodeRegistry } from './registry';
import { moveNodesTo } from './graph';
import type { DefSource } from './geometry';
import type { CanvasGraphState, CanvasNode } from './types';
import type { Point } from './viewport';

/** 派生尺寸源：空词表=无 widgets（默认 160×48，手算同 layout.test 基架）。 */
const src: DefSource = { registry: createNodeRegistry() };

function node(
  id: string,
  x: number,
  y: number,
  size?: { width?: number; height?: number },
): CanvasNode {
  return { id, typeId: 'step', x, y, ...size, data: {} } as CanvasNode;
}

function graphOf(nodes: CanvasNode[]): CanvasGraphState {
  return { nodes, edges: [], groups: [], subgraphs: [] };
}

/** 目标表落回图（生产消费路=controller 批量位置写，内核测试直接用 moveNodesTo 同源）。 */
function applied(nodes: CanvasNode[], targets: ReadonlyMap<string, Point>): CanvasGraphState {
  return moveNodesTo(graphOf(nodes), targets);
}

function at(graph: CanvasGraphState, id: string): Point {
  const found = graph.nodes.find((n) => n.id === id);
  expect(found).toBeDefined();
  return { x: found!.x, y: found!.y };
}

describe('distributeWithGap（固定间隙链式分布，票 07）', () => {
  it('水平：首节点不动，其后步进尺寸+gap（乱序输入按轴序落位、另一轴原样）', () => {
    // 乱序图数组：c(500,70)/a(0,0)/b(100,30)；宽 50 → gap 100 后 b=150、c=300
    const nodes = [
      node('c', 500, 70, { width: 50 }),
      node('a', 0, 0, { width: 50 }),
      node('b', 100, 30, { width: 50 }),
    ];
    const targets = distributeWithGap(src, nodes, 'horizontal', 100);
    expect(targets.get('a')).toEqual({ x: 0, y: 0 });
    expect(targets.get('b')).toEqual({ x: 150, y: 30 });
    expect(targets.get('c')).toEqual({ x: 300, y: 70 });
    // 落位后相邻边到边间隙恒 100（同一 gap 定义）
    const out = applied(nodes, targets);
    const byId = (id: string) => out.nodes.find((n) => n.id === id)!;
    expect(gapBetween(src, byId('a'), byId('b'), 'horizontal')).toBe(100);
    expect(gapBetween(src, byId('b'), byId('c'), 'horizontal')).toBe(100);
  });

  it('垂直：默认高 48、gap 52 → b=100、c=200；x 列不变', () => {
    const nodes = [node('a', 10, 0), node('b', 20, 100), node('c', 30, 300)];
    const targets = distributeWithGap(src, nodes, 'vertical', 52);
    expect(targets.get('a')).toEqual({ x: 10, y: 0 });
    expect(targets.get('b')).toEqual({ x: 20, y: 100 });
    expect(targets.get('c')).toEqual({ x: 30, y: 200 });
  });

  it('双击均分同源：distributeNodes 反算的等间隙喂回 distributeWithGap = 同一落位', () => {
    const nodes = [
      node('a', 0, 0, { width: 50 }),
      node('b', 100, 0, { width: 50 }),
      node('c', 500, 0, { width: 50 }),
      node('d', 600, 0, { width: 50 }),
    ];
    const graph = graphOf(nodes);
    const distributed = distributeNodes(src, graph, new Set(['a', 'b', 'c', 'd']), 'horizontal');
    const equalGap = gapBetween(src, distributed.nodes[0]!, distributed.nodes[1]!, 'horizontal');
    expect(equalGap).toBe(150); // 手算：(600−150)/3
    const parity = applied(nodes, distributeWithGap(src, nodes, 'horizontal', equalGap));
    for (const id of ['a', 'b', 'c', 'd'] as const) {
      expect(at(parity, id)).toEqual(at(distributed, id));
    }
  });

  it('空集/单节点：空目标表（无落位可谈）', () => {
    expect(distributeWithGap(src, [], 'horizontal', 40).size).toBe(0);
    expect(distributeWithGap(src, [node('a', 0, 0)], 'horizontal', 40).size).toBe(0);
  });
});

describe('dragGapSegment（拖一段间隙——前缀不动、后缀平移，票 07）', () => {
  // 行 a(0,0)/b(200,0)/c(400,0)，宽 160：gap0=40、gap1=40
  const row = () => [node('a', 0, 0), node('b', 200, 0), node('c', 400, 0)];

  it('改第一段：a 不动、b/c 后缀整体 +40（后续 gap1 原样 40）', () => {
    const nodes = row();
    const targets = dragGapSegment(src, nodes, 'horizontal', { segment: 0, gap: 80 });
    expect(targets.get('a')).toBeUndefined(); // 前缀不动
    expect(targets.get('b')).toEqual({ x: 240, y: 0 });
    expect(targets.get('c')).toEqual({ x: 440, y: 0 });
    const out = applied(nodes, targets);
    expect(gapBetween(src, out.nodes[0]!, out.nodes[1]!, 'horizontal')).toBe(80);
    expect(gapBetween(src, out.nodes[1]!, out.nodes[2]!, 'horizontal')).toBe(40); // 不二次均分
  });

  it('改第二段：a/b 不动、c 单独平移；目标 gap 精确命中', () => {
    const nodes = row();
    const targets = dragGapSegment(src, nodes, 'horizontal', { segment: 1, gap: 10 });
    expect(targets.get('a')).toBeUndefined();
    expect(targets.get('b')).toBeUndefined();
    expect(targets.get('c')).toEqual({ x: 370, y: 0 });
    const out = applied(nodes, targets);
    expect(gapBetween(src, out.nodes[1]!, out.nodes[2]!, 'horizontal')).toBe(10);
  });

  it('垂直轴对称：y 后缀平移、x 不动', () => {
    const nodes = [node('a', 0, 0), node('b', 0, 200), node('c', 0, 400)]; // gap 152
    const targets = dragGapSegment(src, nodes, 'vertical', { segment: 0, gap: 200 });
    expect(targets.get('b')).toEqual({ x: 0, y: 248 });
    expect(targets.get('c')).toEqual({ x: 0, y: 448 });
  });

  it('无变化/越界段：空目标表（门面据此零写零快照）', () => {
    const nodes = row();
    expect(dragGapSegment(src, nodes, 'horizontal', { segment: 0, gap: 40 }).size).toBe(0);
    expect(dragGapSegment(src, nodes, 'horizontal', { segment: 2, gap: 80 }).size).toBe(0);
    expect(dragGapSegment(src, nodes, 'horizontal', { segment: -1, gap: 80 }).size).toBe(0);
    expect(dragGapSegment(src, [], 'horizontal', { segment: 0, gap: 80 }).size).toBe(0);
  });
});
