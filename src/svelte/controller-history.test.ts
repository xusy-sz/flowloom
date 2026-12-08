/** 历史时间线控制器面（票 05，spec §4.7）：getHistory 只读条目（标签读取时差分、
 * 永不暴露图快照）、jumpToHistory 与连续 undo/redo 等价、外部写入零快照且 rebase 后
 * 标签仍描述真实差异。controller 无头——node 环境直测（controller-animation 先例）。 */
import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../kernel/index';
import type { CanvasGraphState } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';

function registry() {
  return createNodeRegistry([
    {
      typeId: 'step',
      label: '步骤',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
  ]);
}

function node(id: string, x = 0) {
  return { id, typeId: 'step', x, y: 0, data: {} };
}

/** 初始两节点 a(0,0)/b(200,0) 一条边 e1（首格标签=结构+连接 mixed，后续断言避开）。 */
function demoController() {
  const wired = addEdge(addNode(addNode(createGraph(), node('a')), node('b', 200)), {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return createCanvasController({ registry: registry(), initialGraph: wired });
}

describe('controller 历史时间线 API（票 05）', () => {
  it('getHistory：最旧→最新索引、current 指针、标签读时差分且不暴露快照', () => {
    const controller = demoController();
    controller.moveNode('a', 10, 10);
    controller.setNodeData('a', { v: 1 });
    controller.addNode(node('c'));
    const history = controller.getHistory();
    expect(history.map((entry) => entry.index)).toEqual([0, 1, 2, 3]);
    expect(history.map((entry) => entry.current)).toEqual([false, false, false, true]);
    expect(history[1]?.label).toEqual({ kind: 'move', count: 1 });
    expect(history[2]?.label).toEqual({ kind: 'data', count: 1 });
    expect(history[3]?.label).toEqual({ kind: 'add-nodes', count: 1, typeIds: ['step'] });
    for (const entry of history) {
      expect(Object.keys(entry).sort()).toEqual(['current', 'index', 'label']);
    }
  });

  it('undo/redo 后 current 随指针移动、条目序与标签不变', () => {
    const controller = demoController();
    controller.moveNode('a', 10, 10);
    controller.addNode(node('c'));
    controller.undo();
    expect(controller.getHistory().map((entry) => entry.current)).toEqual([false, true, false]);
    expect(controller.getHistory()[1]?.label).toEqual({ kind: 'move', count: 1 });
    controller.redo();
    expect(controller.getHistory()[2]?.current).toBe(true);
  });

  it('jumpToHistory 与连续 undo/redo 终态一致（含跨档往返）', () => {
    const jumped = demoController();
    const replayed = demoController();
    for (const controller of [jumped, replayed]) {
      controller.moveNode('a', 10, 10);
      controller.setNodeData('a', { v: 1 });
      controller.addNode(node('c'));
      controller.removeNode('b');
    }
    expect(jumped.jumpToHistory(1)).toBe(true);
    expect(replayed.undo()).toBe(true);
    expect(replayed.undo()).toBe(true);
    expect(replayed.undo()).toBe(true);
    expect(jumped.getState()).toEqual(replayed.getState());
    expect(jumped.getHistory().map((e) => e.current)).toEqual(
      replayed.getHistory().map((e) => e.current),
    );
    expect(jumped.jumpToHistory(4)).toBe(true);
    expect(replayed.redo()).toBe(true);
    expect(replayed.redo()).toBe(true);
    expect(replayed.redo()).toBe(true);
    expect(jumped.getState()).toEqual(replayed.getState());
    expect(jumped.canUndo()).toBe(replayed.canUndo());
    expect(jumped.canRedo()).toBe(replayed.canRedo());
  });

  it('jumpToHistory 同档 true 零通知；越界 false 零状态', () => {
    const controller = demoController();
    controller.moveNode('a', 10, 10);
    let notified = 0;
    const off = controller.subscribe(() => {
      notified += 1;
    });
    const before = controller.getState();
    expect(controller.jumpToHistory(1)).toBe(true);
    expect(notified).toBe(0);
    expect(controller.getState()).toBe(before);
    expect(controller.jumpToHistory(-1)).toBe(false);
    expect(controller.jumpToHistory(99)).toBe(false);
    expect(notified).toBe(0);
    expect(controller.jumpToHistory(0)).toBe(true);
    expect(notified).toBe(1);
    off();
  });

  it('每档跳转都落到对应快照引用（索引-状态严格对应）', () => {
    const controller = demoController();
    const states: CanvasGraphState[] = [controller.getState()];
    controller.moveNode('a', 10, 10);
    states.push(controller.getState());
    controller.setNodeData('a', { v: 2 });
    states.push(controller.getState());
    controller.addNode(node('c'));
    states.push(controller.getState());
    for (let index = 0; index < states.length; index += 1) {
      expect(controller.jumpToHistory(index)).toBe(true);
      expect(controller.getState()).toBe(states[index]);
    }
  });

  it('外部写入零快照；rebase 后标签仍描述真实差异且外部变化撤销后存活', () => {
    const controller = demoController();
    controller.moveNode('a', 10, 0);
    const lengthBefore = controller.getHistory().length;
    controller.applyExternal({ nodes: { upsert: [{ id: 'c', typeId: 'step' }] } });
    const history = controller.getHistory();
    expect(history.length).toBe(lengthBefore); // 外部写入不占历史格
    expect(history[1]?.label).toEqual({ kind: 'move', count: 1 }); // 重算后仍=用户移动
    expect(controller.canUndo()).toBe(true);
    controller.undo();
    expect(controller.getState().nodes.some((n) => n.id === 'c')).toBe(true); // 外部变化存活
    expect(controller.getState().nodes.find((n) => n.id === 'a')?.x).toBe(0);
  });

  it('跳档后新提交截断未来（redo 失效，同 undo 后新提交）', () => {
    const controller = demoController();
    controller.moveNode('a', 10, 10);
    controller.moveNode('b', 210, 10);
    controller.jumpToHistory(1);
    controller.addNode(node('c'));
    expect(controller.getHistory().map((entry) => entry.index)).toEqual([0, 1, 2]);
    expect(controller.getHistory()[2]?.current).toBe(true);
    expect(controller.canRedo()).toBe(false);
    expect(controller.getHistory()[2]?.label).toEqual({
      kind: 'add-nodes',
      count: 1,
      typeIds: ['step'],
    });
  });
});
