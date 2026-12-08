// controller 只读姿态门面缝（票 14，吃票 08 定稿）：旁挂槽（setReadOnly/isReadOnly
// 值语义通知）+交互机逐入口拦（选择/拖节点与组/拖线/改连/reroute/Delete）+
// 翻转收场（拖动落恰一张快照、连线中止零快照、框选取消、菜单关闭）。命令面与
// 程序化写面见 controller-readonly-commands.test.ts。
import { describe, expect, it } from 'vitest';
import { semanticHash, toUiFormat } from '../kernel/serialize';
import {
  click,
  ctrlMod,
  down,
  key,
  keyUp,
  makeController,
  move,
  noMod,
  notificationCounter,
  up,
  wheel,
} from '../../fixtures/readonly-controller';

describe('只读姿态·API 与旁挂纪律', () => {
  it('缺省 false；翻转恰一次通知、同值不通知；布尔化入参', () => {
    const c = makeController();
    expect(c.isReadOnly()).toBe(false);
    const fired = notificationCounter(c);
    c.setReadOnly(false);
    expect(fired()).toBe(0);
    c.setReadOnly(true);
    expect(fired()).toBe(1);
    expect(c.isReadOnly()).toBe(true);
    c.setReadOnly(true);
    expect(fired()).toBe(1); // 同值不通知
    c.setReadOnly(false);
    expect(fired()).toBe(2);
    expect(c.isReadOnly()).toBe(false);
    c.setReadOnly(1 as unknown as boolean); // !! 归一
    expect(c.isReadOnly()).toBe(true);
    c.setReadOnly(undefined as unknown as boolean);
    expect(c.isReadOnly()).toBe(false);
  });

  it('旁挂纪律：零快照、不进 UI 格式/语义哈希、跨 applyExternalGraph 与 undo 存活', () => {
    const c = makeController();
    c.moveNode('a', 20, 0); // 一张用户快照（基线）
    const ui = toUiFormat(c.getState(), c.getViewport());
    const hash = semanticHash(ui);
    c.setReadOnly(true);
    expect(c.canUndo()).toBe(true);
    expect(semanticHash(toUiFormat(c.getState(), c.getViewport()))).toBe(hash);
    expect('readOnly' in c.getState()).toBe(false);
    c.undo(); // 回退用户位移不影响姿态
    expect(c.isReadOnly()).toBe(true);
    c.applyExternalGraph({
      nodes: [
        { id: 'a', typeId: 'src', x: 0, y: 0 },
        { id: 'b', typeId: 'dst', x: 300, y: 0 },
      ],
      edges: [],
      groups: [],
    });
    expect(c.isReadOnly()).toBe(true); // 整包替换不冲掉旁挂槽
  });
});

describe('只读姿态·选择机（保留看/选区，不起拖动）', () => {
  it('点节点=照常选中但手势落 idle；pointer-move 零图写；松开零快照', () => {
    const c = makeController();
    c.setReadOnly(true);
    c.dispatchInput(down(80, 24));
    expect(c.getSelectionState().selected).toEqual(new Set(['a']));
    expect(c.getSelectionState().gesture.kind).toBe('idle'); // 不起拖动
    const before = c.getState();
    const fired = notificationCounter(c);
    c.dispatchInput(move(400, 400));
    c.dispatchInput(up(400, 400));
    expect(c.getState()).toBe(before); // 图零变化
    expect(fired()).toBe(0);
    expect(c.canUndo()).toBe(false);
  });

  it('Ctrl 增选照常（切换成员）且不起拖', () => {
    const c = makeController();
    c.setReadOnly(true);
    click(c, 80, 24);
    click(c, 380, 24, true);
    expect(c.getSelectionState().selected).toEqual(new Set(['a', 'b']));
    expect(c.getSelectionState().gesture.kind).toBe('idle');
    click(c, 380, 24, true);
    expect(c.getSelectionState().selected).toEqual(new Set(['a']));
  });

  it('框选照常（选区改变、图零变化零快照）', () => {
    const c = makeController();
    c.setReadOnly(true);
    c.dispatchInput(down(900, 500));
    expect(c.getSelectionState().gesture.kind).toBe('box');
    c.dispatchInput(move(-20, -20));
    c.dispatchInput(up(-20, -20));
    expect(c.getSelectionState().selected).toEqual(new Set(['a', 'b', 'c']));
    expect(c.getSelectionState().gesture.kind).toBe('idle');
    expect(c.getState().nodes).toHaveLength(3);
    expect(c.canUndo()).toBe(false);
  });

  it('拖组框=成员选中但不起整组拖动', () => {
    const c = makeController();
    click(c, 80, 24);
    click(c, 380, 24, true);
    expect(c.toggleGroupSelection()).toBe(true);
    const group = c.getState().groups[0]!;
    c.setReadOnly(true);
    click(c, 900, 500); // 清选（只读下空白按压照常起框选，松开落空选）
    const x = group.x + group.width - 2; // 框内边带（非节点体）
    const y = group.y + group.height - 2;
    c.dispatchInput(down(x, y));
    expect(c.getSelectionState().selected).toEqual(new Set(['a', 'b']));
    expect(c.getSelectionState().gesture.kind).toBe('idle');
    const before = c.getState();
    c.dispatchInput(move(x + 40, y + 40));
    expect(c.getState()).toBe(before);
  });

  it('Delete 机内路忽略（解绑命令后也无后门）；Escape 照常清选区', () => {
    const c = makeController();
    c.setReadOnly(true);
    click(c, 80, 24);
    const fired = notificationCounter(c);
    c.dispatchInput(key('Delete'));
    expect(c.getState().nodes).toHaveLength(3);
    expect(c.getSelectionState().selected).toEqual(new Set(['a']));
    expect(c.canUndo()).toBe(false);
    expect(fired()).toBe(0);
    c.dispatchInput(key('Escape'));
    expect(c.getSelectionState().selected).toEqual(new Set());
  });
});

describe('只读姿态·视口域不拦（票 14）', () => {
  it('空格平移与滚轮缩放照常（视口不入 undo，也不受只读管）', () => {
    const c = makeController();
    c.setReadOnly(true);
    c.dispatchInput(key(' '));
    c.dispatchInput(down(900, 500));
    c.dispatchInput(move(950, 540));
    c.dispatchInput(up(950, 540));
    c.dispatchInput(keyUp(' '));
    expect(c.getViewport().offsetX).not.toBe(0);
    const scale = c.getViewport().scale;
    c.dispatchInput(wheel(100, 100, -100));
    expect(c.getViewport().scale).toBeGreaterThan(scale);
    expect(c.canUndo()).toBe(false);
  });
});

describe('只读姿态·连线机与 reroute 机', () => {
  it('端口按压不起连线，落选区机照常选中节点；零写零快照', () => {
    const c = makeController();
    c.setReadOnly(true);
    c.dispatchInput(down(158, 34)); // a.out 端口热区（节点矩形内侧——右缘 160 半开）
    expect(c.getLinkState().gesture.kind).toBe('idle');
    expect(c.getSelectionState().selected).toEqual(new Set(['a']));
    expect(c.getSelectionState().gesture.kind).toBe('idle');
    c.dispatchInput(move(300, 34));
    c.dispatchInput(up(300, 34));
    expect(c.getState().edges).toHaveLength(1);
    expect(c.canUndo()).toBe(false);
  });

  it('已连接 input 端口也不起改连', () => {
    const c = makeController();
    c.setReadOnly(true);
    c.dispatchInput(down(300, 34)); // b.in
    expect(c.getLinkState().gesture.kind).toBe('idle');
    expect(c.getSelectionState().selected).toEqual(new Set(['b']));
    expect(c.getState().edges[0]).toMatchObject({ id: 'e1' });
  });

  it('边路径按压=只选边（选区机）：不插点、不起拖、不改图、一次通知', () => {
    const c = makeController();
    c.setReadOnly(true);
    click(c, 380, 24); // 选 b
    const fired = notificationCounter(c);
    c.dispatchInput(down(235, 34)); // e1 路径中点（a.out→b.in 直线 y=34）
    expect(c.getRerouteState().gesture.kind).toBe('idle'); // 只读不插点不起拖
    expect(c.getSelectionState().gesture.kind).toBe('idle'); // 不落框选
    expect(c.getSelectionState().selected).toEqual(new Set()); // 点边替换节点选区
    expect([...(c.getSelectionState().edges ?? [])]).toEqual(['e1']); // 选边=看（票 13）
    expect(c.getState().edges[0]?.reroutes).toBeUndefined();
    expect(fired()).toBe(1); // 选区变化恰一次通知
    c.dispatchInput(up(235, 34));
    expect(c.canUndo()).toBe(false);
  });

  it('中继点按压=吞掉无动作：不拖点、不删点、不清选区', () => {
    const c = makeController(true);
    c.setReadOnly(true);
    click(c, 380, 24); // 选 b
    c.dispatchInput(down(235, 90)); // 既有中继点
    expect(c.getRerouteState().gesture.kind).toBe('idle');
    expect(c.getSelectionState().selected).toEqual(new Set(['b']));
    c.dispatchInput(up(235, 90));
    expect(c.getState().edges[0]?.reroutes).toEqual([{ x: 235, y: 90 }]); // 点击不删
    expect(c.canUndo()).toBe(false);
  });
});

describe('只读姿态·翻转收场', () => {
  it('拖动中翻转=按松手收尾：位移落恰一张快照、手势 idle、之后不再写', () => {
    const c = makeController();
    c.dispatchInput(down(80, 24));
    c.dispatchInput(move(120, 24)); // a 位移到 x=40（暂存）
    const fired = notificationCounter(c);
    c.setReadOnly(true);
    expect(fired()).toBe(1); // 收场合并进这一次通知
    expect(c.getSelectionState().gesture.kind).toBe('idle');
    expect(c.getState().nodes[0]).toMatchObject({ x: 40 });
    expect(c.canUndo()).toBe(true);
    c.dispatchInput(move(300, 300));
    expect(c.getState().nodes[0]).toMatchObject({ x: 40 }); // 翻转后不再拖动
    expect(fired()).toBe(1);
    c.undo();
    expect(c.getState().nodes[0]).toMatchObject({ x: 0 });
  });

  it('reroute 拖动中翻转=按松手收尾：新插点保留、恰一张快照', () => {
    const c = makeController();
    c.dispatchInput(down(235, 34)); // 边路径原位插点并抓起
    c.dispatchInput(move(250, 100));
    const fired = notificationCounter(c);
    c.setReadOnly(true);
    expect(fired()).toBe(1);
    expect(c.getRerouteState().gesture.kind).toBe('idle');
    expect(c.getState().edges[0]?.reroutes).toEqual([{ x: 250, y: 100 }]);
    expect(c.canUndo()).toBe(true);
    c.dispatchInput(move(400, 400));
    expect(c.getState().edges[0]?.reroutes).toEqual([{ x: 250, y: 100 }]);
    expect(fired()).toBe(1);
    c.undo();
    expect(c.getState().edges[0]?.reroutes).toBeUndefined();
  });

  it('连线手势中翻转=中止：零写入零快照、手势 idle；随后的松开不建边', () => {
    const c = makeController();
    c.dispatchInput(down(160, 34)); // a.out 起线
    expect(c.getLinkState().gesture.kind).toBe('drag');
    c.dispatchInput(move(300, 34));
    const fired = notificationCounter(c);
    c.setReadOnly(true);
    expect(fired()).toBe(1);
    expect(c.getLinkState().gesture.kind).toBe('idle');
    expect(c.getState().edges).toHaveLength(1);
    expect(c.canUndo()).toBe(false);
    c.dispatchInput(up(300, 34));
    expect(c.getState().edges).toHaveLength(1);
  });

  it('框选中翻转=取消框选：选区不变、零快照；选区跨翻转存活', () => {
    const c = makeController();
    click(c, 380, 24); // 先选 b
    c.dispatchInput(down(900, 500, ctrlMod)); // 增选框选基底 {b}
    c.dispatchInput(move(1000, 600));
    expect(c.getSelectionState().gesture.kind).toBe('box');
    c.setReadOnly(true);
    expect(c.getSelectionState().gesture.kind).toBe('idle');
    expect(c.getSelectionState().selected).toEqual(new Set(['b'])); // 选区不变
    expect(c.canUndo()).toBe(false);
  });

  it('切回 false 只恢复入口、不碰进行中的东西；同值不通知', () => {
    const c = makeController();
    c.setReadOnly(true);
    const fired = notificationCounter(c);
    c.setReadOnly(false);
    expect(fired()).toBe(1);
    expect(c.getSelectionState().gesture.kind).toBe('idle');
    c.setReadOnly(false);
    expect(fired()).toBe(1);
    c.dispatchInput(down(80, 24));
    c.dispatchInput(move(120, 24));
    c.dispatchInput(up(120, 24));
    expect(c.getState().nodes[0]).toMatchObject({ x: 40 }); // 编辑手势恢复
  });

  it('翻转关闭右键菜单（合并进同一次通知）', () => {
    const c = makeController();
    c.dispatchInput({ type: 'contextmenu', x: 80, y: 24, modifiers: noMod });
    expect(c.getContextMenuState()).toBeDefined();
    const fired = notificationCounter(c);
    c.setReadOnly(true);
    expect(c.getContextMenuState()).toBeUndefined();
    expect(fired()).toBe(1);
  });
});
