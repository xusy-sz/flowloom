// minimap 类型统计单测（票 06）：按 typeId 聚合、注册表 label 取名、排序与总数——
// 纯函数 node 环境直测；悬浮时机（不悬浮不计算）由组件挂载缝覆盖。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from '../kernel/registry';
import { minimapStats } from './minimap-model';
import type { CanvasNode } from '../kernel/index';

function node(id: string, typeId: string): CanvasNode {
  return { id, typeId, x: 0, y: 0, data: {} };
}

const registry = createNodeRegistry([
  { typeId: 'step', label: '步骤', inputs: [], outputs: [] },
  { typeId: 'review', label: '审查', inputs: [], outputs: [] },
]);

describe('minimapStats（票 06：悬浮统计聚合）', () => {
  it('按 typeId 计数，label 取注册表；总数=节点数', () => {
    const stats = minimapStats(
      [node('a', 'step'), node('b', 'step'), node('c', 'review')],
      registry,
    );
    expect(stats.total).toBe(3);
    expect(stats.rows).toEqual([
      { typeId: 'step', label: '步骤', count: 2 },
      { typeId: 'review', label: '审查', count: 1 },
    ]);
  });

  it('注册表未命中的 typeId 回退显示 typeId 本身（词表外数据不炸）', () => {
    const stats = minimapStats([node('x', 'ghost')], registry);
    expect(stats.rows).toEqual([{ typeId: 'ghost', label: 'ghost', count: 1 }]);
  });

  it('同计数按 typeId 升序（稳定输出），空图=0 行', () => {
    const stats = minimapStats([node('b', 'review'), node('a', 'step')], registry);
    expect(stats.rows.map((r) => r.typeId)).toEqual(['review', 'step']);
    expect(minimapStats([], registry)).toEqual({ total: 0, rows: [] });
  });
});
