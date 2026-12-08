// controller 批量位置写面（票 07 间距手柄手势路）：预览帧只写视图不落快照、
// 收口恰一张快照（一次 undo 全回）、无变化帧零写零通知、无预览 commit=false
// 零快照。图形经 initialGraph 预置（初始态不进快照队列——恰一张判据不被污染，
// controller-layout.test 先例）；不走 dispatchInput（本面是手柄卫星的公共写路）。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import type { CanvasController } from './controller-types';
import type { CanvasGraphState, CanvasNode } from '../kernel/types';

function step(id: string, x: number, y: number): CanvasNode {
  return { id, typeId: 'step', x, y, data: {} };
}

function controllerWith(nodes: CanvasNode[]): CanvasController {
  const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
  const graph: CanvasGraphState = { nodes, edges: [], groups: [], subgraphs: [] };
  return createCanvasController({ registry, initialGraph: graph });
}

function positions(controller: CanvasController, ids: string[]): { x: number; y: number }[] {
  return ids.map((id) => {
    const node = controller.getState().nodes.find((n) => n.id === id);
    expect(node).toBeDefined();
    return { x: node!.x, y: node!.y };
  });
}

describe('controller.previewNodePositions / commitNodePositions（票 07）', () => {
  it('预览帧零快照、收口恰一张：多帧拖动一次 undo 全回', () => {
    const controller = controllerWith([step('a', 0, 0), step('b', 200, 0), step('c', 400, 0)]);
    expect(controller.canUndo()).toBe(false); // 基线（初始图不入栈）
    controller.previewNodePositions(
      new Map([
        ['b', { x: 240, y: 0 }],
        ['c', { x: 440, y: 0 }],
      ]),
    );
    expect(positions(controller, ['a', 'b', 'c'])).toEqual([
      { x: 0, y: 0 },
      { x: 240, y: 0 },
      { x: 440, y: 0 },
    ]);
    expect(controller.canUndo()).toBe(false); // 手势帧不落账
    controller.previewNodePositions(
      new Map([
        ['b', { x: 260, y: 0 }],
        ['c', { x: 460, y: 0 }],
      ]),
    );
    expect(controller.canUndo()).toBe(false);
    expect(controller.commitNodePositions()).toBe(true); // 松手恰一张
    expect(controller.canUndo()).toBe(true);
    expect(controller.undo()).toBe(true);
    expect(positions(controller, ['a', 'b', 'c'])).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 400, y: 0 },
    ]);
    expect(controller.undo()).toBe(false); // 恰一张，无逐节点快照
  });

  it('无预览的 commit=false、无变化帧零写零通知（no-op 面）', () => {
    const controller = controllerWith([step('a', 0, 0), step('b', 200, 0)]);
    let fired = 0;
    controller.subscribe(() => (fired += 1));
    expect(controller.commitNodePositions()).toBe(false);
    expect(fired).toBe(0);
    controller.previewNodePositions(new Map([['b', { x: 200, y: 0 }]])); // 已在目标位
    expect(fired).toBe(0);
    expect(controller.canUndo()).toBe(false);
  });

  it('位移不改选区；未知/他容器 id 忽略（容器写回既有语义）', () => {
    const controller = controllerWith([step('a', 0, 0), step('b', 200, 0)]);
    controller.dispatchInput({
      type: 'pointer-down',
      x: 80,
      y: 24,
      button: 0,
      modifiers: [],
    });
    controller.dispatchInput({ type: 'pointer-up', x: 80, y: 24, modifiers: [] });
    const selected = controller.getSelectionState().selected;
    controller.previewNodePositions(
      new Map([
        ['b', { x: 250, y: 10 }],
        ['ghost', { x: 1, y: 1 }],
      ]),
    );
    expect(controller.getSelectionState().selected).toEqual(selected);
    expect(positions(controller, ['b'])).toEqual([{ x: 250, y: 10 }]);
    expect(controller.commitNodePositions()).toBe(true);
    controller.undo();
    expect(controller.getSelectionState().selected).toEqual(selected);
  });
});
