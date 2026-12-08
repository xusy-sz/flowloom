// 组框缩放命令（票 12）：resizeGroup 合并「框几何+成员结算」恰一张快照（undo 同时
// 还原尺寸与成员籍）；中心规则/锁定/他组在 kernel 测试钉死，这里复核门面收口：选区
// 保持、节点/连线原样、折叠组禁用缩放、未知组/无变化零快照。无 DOM。
import { describe, expect, it } from 'vitest';
import { groupNodes } from '../kernel/index';
import type { Bounds, CanvasGraphState, ModifierKey } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { semanticHash } from '../kernel/serialize';
import { createCanvasController, type CanvasController } from './controller';

const noMod: ModifierKey[] = [];

function registry() {
  return createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
}

/** a(0,0)/b(0,500) 成组 g1（框 -20,-20,200×588）；c(700,0) 组外；e1 a→b 组内。 */
function demo(): CanvasController {
  const base: CanvasGraphState = {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: { label: 'A' } },
      { id: 'b', typeId: 'step', x: 0, y: 500, data: {} },
      { id: 'c', typeId: 'step', x: 700, y: 0, data: {} },
    ],
    edges: [{ id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } }],
    groups: [],
    subgraphs: [],
  };
  const grouped = groupNodes({ registry: registry() }, base, 'g1', ['a', 'b']);
  return createCanvasController({ registry: registry(), initialGraph: grouped });
}

function groupOf(c: CanvasController) {
  return c.getState().groups.find((g) => g.id === 'g1');
}

/** 覆盖 a/c、排除 b（b 中心 y=524 在框外）的目标框。 */
const TALL_BOUNDS: Bounds = { minX: -40, minY: -40, maxX: 820, maxY: 100 };

describe('controller.resizeGroup（票 12 一次手势一张快照）', () => {
  it('框与成员籍同值提交恰一张快照；undo 同时还原尺寸与归属、redo 再结算', () => {
    const c = demo();
    const before = c.toUiFormat();
    const nodesBefore = c.getState().nodes;
    expect(c.canUndo()).toBe(false);
    expect(c.resizeGroup('g1', TALL_BOUNDS)).toBe(true);
    expect(groupOf(c)).toMatchObject({ x: -40, y: -40, width: 860, height: 140 });
    expect(groupOf(c)?.memberIds).toEqual(['a', 'c']); // b 中心出框移出、c 中心入框加入
    expect(c.getState().nodes).toBe(nodesBefore); // 节点绝对坐标/素材身份原样
    expect(c.getState().edges).toHaveLength(1);
    expect(semanticHash(c.toUiFormat())).toBe(semanticHash(before)); // 组框/成员籍属布局面
    const ui = c.toUiFormat();
    expect(ui.layout.groups?.[0]?.memberIds).toEqual(['a', 'c']);
    expect(ui.layout.groups?.[0]).toMatchObject({ x: -40, y: -40, width: 860, height: 140 });
    expect(c.canUndo()).toBe(true);
    expect(c.undo()).toBe(true);
    expect(groupOf(c)).toMatchObject({ x: -20, y: -20, width: 200, height: 588 });
    expect(groupOf(c)?.memberIds).toEqual(['a', 'b']);
    expect(c.canUndo()).toBe(false); // 恰一张：一次 undo 全回
    expect(c.redo()).toBe(true);
    expect(groupOf(c)?.memberIds).toEqual(['a', 'c']);
  });

  it('选区集保持不变（成员增减不改选中 id）', () => {
    const c = demo();
    c.dispatchInput({ type: 'pointer-down', x: 170, y: 10, button: 0, modifiers: noMod });
    c.dispatchInput({ type: 'pointer-up', x: 170, y: 10, modifiers: noMod });
    const selected = c.getSelectionState().selected;
    expect([...selected].sort()).toEqual(['a', 'b']);
    c.resizeGroup('g1', TALL_BOUNDS);
    expect(c.getSelectionState().selected).toEqual(selected);
  });

  it('锁定节点不加入：编号集锁 c 时 c 留在组外', () => {
    const c = demo();
    c.setNodeLocks({ ids: ['c'] });
    c.resizeGroup('g1', TALL_BOUNDS);
    expect(groupOf(c)?.memberIds).toEqual(['a']);
    c.setNodeLocks(undefined);
  });

  it('折叠组禁用缩放（零快照 false）；未知组同判', () => {
    const c = demo();
    expect(c.toggleGroupCollapsed('g1')).toBe(true);
    const collapsed = groupOf(c);
    expect(c.resizeGroup('g1', TALL_BOUNDS)).toBe(false);
    expect(groupOf(c)).toBe(collapsed);
    expect(c.resizeGroup('nope', TALL_BOUNDS)).toBe(false);
    expect(groupOf(c)).toBe(collapsed);
  });

  it('框与成员籍皆无变化=零快照 false', () => {
    const c = demo();
    expect(c.resizeGroup('g1', { minX: -20, minY: -20, maxX: 180, maxY: 568 })).toBe(false);
    expect(c.canUndo()).toBe(false);
  });
});
