// controller 分组折叠命令（票 10）：toggleGroupCollapsed 折叠/展开各恰一张快照（undo
// 回相位、redo 再折）；未知组 no-op 零快照零订阅；只读姿态只拦用户手势、程序化恒放行
// （复核 P0 统一）；折叠布局住 UI 格式 layout.groups、semanticHash 恒不变；选区/图数据
// 保持原样（选中成员折叠后仍选中，仅挂载面隐藏——渲染层负责）。
import { describe, expect, it } from 'vitest';
import { groupNodes } from '../kernel/index';
import { GROUP_COLLAPSED_HEIGHT, GROUP_COLLAPSED_WIDTH } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { semanticHash } from '../kernel/serialize';
import type { CanvasGraphState, ModifierKey } from '../kernel/types';
import { createCanvasController, type CanvasController } from './controller';

const noMod: ModifierKey[] = [];

function registry() {
  return createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
}

/** a(0,0)/b(200,0) 成组 g1（框 -20,-20,400×88）；c(600,0) 组外；e1 组内、e2 跨界。 */
function demo(): CanvasController {
  const base: CanvasGraphState = {
    nodes: [
      { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      { id: 'c', typeId: 'step', x: 600, y: 0, data: {} },
    ],
    edges: [
      { id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } },
      { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'c', portId: 'in' } },
    ],
    groups: [],
    subgraphs: [],
  };
  const grouped: CanvasGraphState = groupNodes({ registry: registry() }, base, 'g1', ['a', 'b']);
  return createCanvasController({ registry: registry(), initialGraph: grouped });
}

function groupOf(c: CanvasController) {
  return c.getState().groups.find((g) => g.id === 'g1');
}

describe('controller.toggleGroupCollapsed（票 10 命令式恰一张快照）', () => {
  it('折叠→expandedBounds+固定卡片盒恰一张快照；undo 回展开、redo 回折叠', () => {
    const c = demo();
    const before = c.toUiFormat();
    expect(c.canUndo()).toBe(false); // initialGraph 不入队
    expect(c.toggleGroupCollapsed('g1')).toBe(true);
    const collapsed = groupOf(c);
    expect(collapsed?.collapsed).toBe(true);
    expect(collapsed?.width).toBe(GROUP_COLLAPSED_WIDTH);
    expect(collapsed?.height).toBe(GROUP_COLLAPSED_HEIGHT);
    expect(c.getState().nodes).toHaveLength(3); // 图数据原样
    expect(c.getState().edges).toHaveLength(2);
    expect(c.canUndo()).toBe(true);
    expect(c.undo()).toBe(true);
    expect(groupOf(c)).not.toHaveProperty('collapsed');
    expect(groupOf(c)?.width).toBe(before.layout.groups?.[0]?.width);
    expect(c.redo()).toBe(true);
    expect(groupOf(c)?.collapsed).toBe(true);
  });

  it('展开相位再 toggle：字段全清、恰一张新快照（逐次 undo 各回一相）', () => {
    const c = demo();
    let notified = 0;
    const off = c.subscribe(() => {
      notified += 1;
    });
    try {
      c.toggleGroupCollapsed('g1');
      const afterCollapse = notified;
      c.toggleGroupCollapsed('g1');
      expect(notified).toBe(afterCollapse + 1); // 每次 toggle 一次订阅
      expect(groupOf(c)).not.toHaveProperty('expandedBounds');
      c.undo(); // 回折叠相
      expect(groupOf(c)?.collapsed).toBe(true);
      c.undo(); // 回初始展开相
      expect(groupOf(c)).not.toHaveProperty('collapsed');
      expect(c.undo()).toBe(false); // 队列尽头
    } finally {
      off();
    }
  });

  it('未知组 no-op：false 零快照零订阅；只读下程序化恒放行（恰一张快照）', () => {
    const c = demo();
    let notified = 0;
    const off = c.subscribe(() => {
      notified += 1;
    });
    try {
      expect(c.toggleGroupCollapsed('ghost')).toBe(false);
      expect(notified).toBe(0);
      // 只读姿态拦用户手势，不拦程序写（与 toggleNodeCollapsed/resizeGroup/
      // duplicateSelection 同姿态；渲染层折叠钮/双击组头各自判只读）。
      c.setReadOnly(true);
      expect(c.toggleGroupCollapsed('g1')).toBe(true);
      expect(groupOf(c)?.collapsed).toBe(true);
      expect(notified).toBeGreaterThan(0);
      expect(c.canUndo()).toBe(true);
    } finally {
      off();
    }
  });

  it('UI 格式：折叠字段住 layout.groups、semanticHash 恒不变（门面红线复核）', () => {
    const c = demo();
    const hash = semanticHash(c.toUiFormat());
    c.toggleGroupCollapsed('g1');
    const ui = c.toUiFormat();
    expect(ui.layout.groups?.[0]?.collapsed).toBe(true);
    expect(ui.semantic).not.toHaveProperty('groups');
    expect(semanticHash(ui)).toBe(hash);
    expect(ui.semantic.nodes).toHaveLength(3); // 语义节点不因折叠消失
  });

  it('选区保持：点组框选成员后折叠，选中集不变（成员未挂载属渲染面）', () => {
    const c = demo();
    c.dispatchInput({ type: 'pointer-down', x: 180, y: 10, button: 0, modifiers: noMod });
    c.dispatchInput({ type: 'pointer-up', x: 180, y: 10, modifiers: noMod });
    expect(c.getSelectionState().selected).toEqual(new Set(['a', 'b']));
    c.toggleGroupCollapsed('g1');
    expect(c.getSelectionState().selected).toEqual(new Set(['a', 'b']));
    expect(c.getSelectedNodes().map((n) => n.id)).toEqual(['a', 'b']);
  });
});
