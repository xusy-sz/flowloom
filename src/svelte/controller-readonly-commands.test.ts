// controller 只读姿态·命令面与程序化写面（票 14，吃票 08 定稿）：内建编辑命令按
// id 拦（setRunner 覆写亦拦）/保留命令与宿主命令照跑/程序化写面恒放行/
// applyExternal 零快照/nodeLocks 独立并存。
import { describe, expect, it } from 'vitest';
import { BUILTIN_COMMANDS } from './command-actions';
import {
  click,
  key,
  makeController,
  notificationCounter,
} from '../../fixtures/readonly-controller';

describe('只读姿态·命令面（按 id 拦内建编辑命令）', () => {
  const BLOCKED = [
    BUILTIN_COMMANDS.undo,
    BUILTIN_COMMANDS.redo,
    BUILTIN_COMMANDS.paste,
    BUILTIN_COMMANDS.deleteSelection,
    BUILTIN_COMMANDS.groupToggle,
    BUILTIN_COMMANDS.convertSubgraph,
    BUILTIN_COMMANDS.autoLayout,
    BUILTIN_COMMANDS.nudgeUp,
    BUILTIN_COMMANDS.nudgeDown,
    BUILTIN_COMMANDS.nudgeLeft,
    BUILTIN_COMMANDS.nudgeRight,
    BUILTIN_COMMANDS.nudgeUpLarge,
    BUILTIN_COMMANDS.nudgeDownLarge,
    BUILTIN_COMMANDS.nudgeLeftLarge,
    BUILTIN_COMMANDS.nudgeRightLarge,
  ];

  it('内建编辑命令按 id 拦：executeCommand 返回 false 且 setRunner 覆写也不执行', () => {
    const c = makeController();
    c.setReadOnly(true);
    for (const id of BLOCKED) {
      let ran = 0;
      c.commands.setRunner(id, () => (ran += 1));
      expect(c.commands.executeCommand(id)).toBe(false);
      expect(ran).toBe(0);
    }
  });

  it('保留命令照跑：复制/适配/取消手势/遍历/激活/缩放+宿主注册命令', () => {
    const c = makeController();
    c.setReadOnly(true);
    const scale = c.getViewport().scale;
    expect(c.commands.executeCommand(BUILTIN_COMMANDS.zoomIn)).toBe(true); // 真实执行体
    expect(c.getViewport().scale).toBeGreaterThan(scale);
    const allowed = [
      BUILTIN_COMMANDS.copy,
      BUILTIN_COMMANDS.fitView,
      BUILTIN_COMMANDS.cancelGesture,
      BUILTIN_COMMANDS.selectNext,
      BUILTIN_COMMANDS.selectPrev,
      BUILTIN_COMMANDS.activateSelection,
      BUILTIN_COMMANDS.zoomIn,
      BUILTIN_COMMANDS.zoomOut,
    ];
    for (const id of allowed) {
      let ran = 0;
      c.commands.setRunner(id, () => (ran += 1));
      expect(c.commands.executeCommand(id)).toBe(true);
      expect(ran).toBe(1);
    }
    let hostRan = 0;
    c.commands.register({ id: 'host:inspect', label: '宿主自检', run: () => (hostRan += 1) });
    expect(c.commands.executeCommand('host:inspect')).toBe(true);
    expect(hostRan).toBe(1);
  });

  it('程序化控制器方法照常（锁单同款：库只保证自己的 UI 不写）', () => {
    const c = makeController();
    c.setReadOnly(true);
    c.addNode({ id: 'n', typeId: 'src', x: 900, y: 0, data: {} });
    expect(c.getState().nodes).toHaveLength(4);
    c.moveNode('n', 950, 20);
    expect(c.getState().nodes.find((n) => n.id === 'n')).toMatchObject({ x: 950, y: 20 });
    c.setNodeData('n', { label: '进度' });
    expect(c.getState().nodes.find((n) => n.id === 'n')?.data).toEqual({ label: '进度' });
    expect(c.undo()).toBe(true); // 程序面 undo 放行（回退 setNodeData）
    expect(c.getState().nodes.find((n) => n.id === 'n')?.data).toEqual({});
    expect(c.stackNodes(['a', 'b'], { top: 0, left: 0 })).toBe(true);
    c.addNode({ id: 'w', typeId: 'src', x: 0, y: 300, data: {} });
    expect(c.autoLayout()).toBe(true);
    // 程序面复制/粘贴/折叠照常（只读不是锁单谓词）
    click(c, 80, 24); // 选 a
    const beforePaste = c.getState().nodes.length;
    expect(c.copySelection()).toBeTruthy();
    expect(c.paste()?.size).toBe(1);
    expect(c.getState().nodes).toHaveLength(beforePaste + 1);
    expect(c.toggleNodeCollapsed('a')).toBe(true);
  });

  it('applyExternal 照常落图并通知（零快照）；readOnly 不被冲掉', () => {
    const c = makeController();
    c.setReadOnly(true);
    const fired = notificationCounter(c);
    c.applyExternal({ nodes: { remove: ['c'] } });
    expect(c.getState().nodes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(fired()).toBe(1);
    expect(c.canUndo()).toBe(false);
    expect(c.isReadOnly()).toBe(true);
  });

  it('与 nodeLocks 两套独立旁挂并存：程序化写锁定节点照常、用户 Delete 双拦', () => {
    const c = makeController();
    c.setNodeLocks({ ids: ['a'] });
    c.setReadOnly(true);
    c.dispatchInput(key('Delete')); // 无选区 no-op
    click(c, 80, 24); // 只读下选中锁定 a
    c.dispatchInput(key('Delete')); // 双拦
    expect(c.getState().nodes).toHaveLength(3);
    c.removeNode('a'); // 程序化写不刷卡（只读不是锁单谓词）
    expect(c.getState().nodes.map((n) => n.id)).toEqual(['b', 'c']);
    expect(c.isReadOnly()).toBe(true);
    c.setNodeLocks(undefined); // 锁单写入独立
    expect(c.isReadOnly()).toBe(true);
  });
});
