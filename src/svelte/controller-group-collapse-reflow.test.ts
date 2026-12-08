// controller 分组折叠让位（票 11）：toggleGroupCollapsed 折叠+让位/展开+还原各仍恰
// 一张快照（undo/redo 精确回相位与坐标）；折叠后手动移动的节点展开保留新位置；锁定
// 外部节点不被推动；让位记录住 UI 格式 layout.groups 且 semanticHash 恒不变。
import { describe, expect, it } from 'vitest';
import { groupNodes } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { semanticHash } from '../kernel/serialize';
import type { CanvasGraphState } from '../kernel/types';
import { createCanvasController, type CanvasController } from './controller';

function registry() {
  return createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
}

/** a(0,0)/b(200,0) 成组 g1（框 -20,-20,400×88）；c(600,0) 同排右侧、d(0,200) 同列
 * 下方、e(1000,600) 远离。 */
function demo(): CanvasController {
  const base: CanvasGraphState = {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      { id: 'c', typeId: 'step', x: 600, y: 0, data: {} },
      { id: 'd', typeId: 'step', x: 0, y: 200, data: {} },
      { id: 'e', typeId: 'step', x: 1000, y: 600, data: {} },
    ],
    edges: [],
    groups: [],
    subgraphs: [],
  };
  const grouped = groupNodes({ registry: registry() }, base, 'g1', ['a', 'b']);
  return createCanvasController({ registry: registry(), initialGraph: grouped });
}

function nodeOf(c: CanvasController, id: string) {
  const node = c.getState().nodes.find((n) => n.id === id);
  expect(node).toBeDefined();
  return node as CanvasGraphState['nodes'][number];
}

function groupOf(c: CanvasController) {
  const group = c.getState().groups.find((g) => g.id === 'g1');
  expect(group).toBeDefined();
  return group as CanvasGraphState['groups'][number];
}

describe('controller.toggleGroupCollapsed 让位（票 11）', () => {
  it('折叠+让位恰一张快照：undo 回展开原位、redo 回折叠让位位', () => {
    const c = demo();
    expect(c.toggleGroupCollapsed('g1')).toBe(true);
    expect(groupOf(c).collapsed).toBe(true);
    expect(nodeOf(c, 'c')).toMatchObject({ x: 420, y: 0 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 176 });
    expect(nodeOf(c, 'e')).toMatchObject({ x: 1000, y: 600 });
    expect(groupOf(c).collapseShifts).toEqual({
      c: { x: 600, y: 0 },
      d: { x: 0, y: 200 },
    });
    expect(c.undo()).toBe(true);
    expect(groupOf(c)).not.toHaveProperty('collapsed');
    expect(nodeOf(c, 'c')).toMatchObject({ x: 600, y: 0 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 200 });
    expect(c.canUndo()).toBe(false);
    expect(c.redo()).toBe(true);
    expect(nodeOf(c, 'c')).toMatchObject({ x: 420, y: 0 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 176 });
    expect(groupOf(c).collapsed).toBe(true);
  });

  it('展开+还原恰一张快照：undo 回折叠让位位、再 undo 回初始', () => {
    const c = demo();
    c.toggleGroupCollapsed('g1');
    expect(c.toggleGroupCollapsed('g1')).toBe(true);
    expect(groupOf(c)).not.toHaveProperty('collapsed');
    expect(nodeOf(c, 'c')).toMatchObject({ x: 600, y: 0 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 200 });
    expect(c.undo()).toBe(true);
    expect(groupOf(c).collapsed).toBe(true);
    expect(nodeOf(c, 'c')).toMatchObject({ x: 420, y: 0 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 176 });
    expect(c.undo()).toBe(true);
    expect(nodeOf(c, 'c')).toMatchObject({ x: 600, y: 0 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 200 });
    expect(c.canUndo()).toBe(false);
  });

  it('折叠后手动移动的节点：展开保留新位置，未动节点仍复原', () => {
    const c = demo();
    c.toggleGroupCollapsed('g1');
    c.moveNode('c', 500, 50); // 手动移动=独立一张快照
    c.toggleGroupCollapsed('g1');
    expect(nodeOf(c, 'c')).toMatchObject({ x: 500, y: 50 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 200 });
    expect(c.undo()).toBe(true); // 回折叠相：c 保持手动位置
    expect(nodeOf(c, 'c')).toMatchObject({ x: 500, y: 50 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 176 });
    expect(c.undo()).toBe(true); // 撤手动移动
    expect(nodeOf(c, 'c')).toMatchObject({ x: 420, y: 0 });
  });

  it('锁定外部节点不被推动：锁定 c 后 c 留在原位，d 照常让位', () => {
    const c = demo();
    c.setNodeLocks({ ids: new Set(['c']) });
    expect(c.toggleGroupCollapsed('g1')).toBe(true);
    expect(nodeOf(c, 'c')).toMatchObject({ x: 600, y: 0 });
    expect(nodeOf(c, 'd')).toMatchObject({ x: 0, y: 176 });
    expect(c.undo()).toBe(true);
    expect(nodeOf(c, 'c')).toMatchObject({ x: 600, y: 0 });
  });

  it('UI 格式：让位锚点住 layout.groups、semanticHash 恒不变、回读后展开复原', () => {
    const c = demo();
    const hash = semanticHash(c.toUiFormat());
    c.toggleGroupCollapsed('g1');
    const ui = c.toUiFormat();
    expect(ui.layout.groups?.[0]?.collapseShifts).toEqual({
      c: { x: 600, y: 0 },
      d: { x: 0, y: 200 },
    });
    expect(ui.semantic).not.toHaveProperty('groups');
    expect(semanticHash(ui)).toBe(hash);
  });
});
