// controller 复制面（票 03）：程序化 duplicateSelection 默认偏移/一次快照/undo 只删
// 副本；Alt 拖拽起手克隆跟手/原节点不动/松开 Alt 不取消；只读拦手势放行程序面；
// fl:duplicate 命令默认 Mod+D 与可序列化绑定；完整组随复制。
import { describe, expect, it } from 'vitest';
import {
  PASTE_OFFSET_PX,
  addNode,
  createGraph,
  parseKeyBindings,
  serializeKeyBindings,
  type CanvasGraphState,
} from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import type { ModifierKey } from '../kernel/types';

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
const noMod: ModifierKey[] = [];

/** 点 a 中心 (80,24) 选中 a。 */
function selectA(controller: CanvasController): void {
  controller.dispatchInput({ type: 'pointer-down', x: 80, y: 24, button: 0, modifiers: noMod });
  controller.dispatchInput({ type: 'pointer-up', x: 80, y: 24, modifiers: noMod });
}

function singleNodeController(graph?: CanvasGraphState): CanvasController {
  const initial =
    graph ?? addNode(createGraph(), { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  return createCanvasController({ registry, initialGraph: initial });
}

describe('controller.duplicateSelection（程序化面——票 03）', () => {
  it('默认偏移 PASTE_OFFSET_PX 一档；新集=副本；恰一张快照 undo 只删副本', () => {
    const controller = singleNodeController();
    selectA(controller);
    const result = controller.duplicateSelection();
    expect(result?.size).toBe(1);
    const copyId = [...(result ?? [])][0]!;
    expect(copyId).not.toBe('a');
    expect(controller.getState().nodes).toHaveLength(2);
    expect(controller.getState().nodes.find((n) => n.id === copyId)).toMatchObject({
      x: PASTE_OFFSET_PX,
      y: PASTE_OFFSET_PX,
    });
    expect(controller.getSelectionState().selected).toEqual(new Set([copyId]));
    expect(controller.undo()).toBe(true);
    expect(controller.getState().nodes).toEqual([expect.objectContaining({ id: 'a', x: 0, y: 0 })]);
  });

  it('自定义 offset 生效；空选区 undefined 零快照零图变化', () => {
    const controller = singleNodeController();
    expect(controller.duplicateSelection()).toBeUndefined();
    const graph = controller.getState();
    selectA(controller);
    const result = controller.duplicateSelection({ x: -5, y: 7 });
    expect(result?.size).toBe(1);
    const copyId = [...(result ?? [])][0]!;
    expect(controller.getState().nodes.find((n) => n.id === copyId)).toMatchObject({
      x: -5,
      y: 7,
    });
    expect(graph.nodes).toHaveLength(1); // 原图引用未被改写
  });
});

describe('Alt 拖拽复制手势（票 03）', () => {
  it('Alt 单击只选中：不克隆、零图变、零快照（未越 3px 死区）', () => {
    const controller = singleNodeController();
    selectA(controller);
    const graph = controller.getState();
    controller.dispatchInput({
      type: 'pointer-down',
      x: 80,
      y: 24,
      button: 0,
      modifiers: ['alt'],
    });
    expect(controller.getSelectionState().gesture.kind).toBe('duplicate-pending');
    expect(controller.getSelectionState().selected).toEqual(new Set(['a']));
    expect(controller.getState()).toBe(graph); // 待定=图零写入
    controller.dispatchInput({ type: 'pointer-move', x: 82, y: 25, modifiers: ['alt'] });
    expect(controller.getState()).toBe(graph); // 死区内仍不克隆
    controller.dispatchInput({ type: 'pointer-up', x: 82, y: 25, modifiers: noMod });
    expect(controller.getState().nodes).toHaveLength(1);
    expect(controller.getSelectionState().gesture.kind).toBe('idle');
    expect(controller.getSelectionState().selected).toEqual(new Set(['a']));
    expect(controller.canUndo()).toBe(false); // 单击零快照
  });

  it('越阈才克隆全选、副本按总位移跟手、原节点不动；中途松开 Alt 不取消；松手一张快照', () => {
    const controller = singleNodeController();
    selectA(controller);
    controller.dispatchInput({
      type: 'pointer-down',
      x: 80,
      y: 24,
      button: 0,
      modifiers: ['alt'],
    });
    const down = controller.getSelectionState();
    expect(down.gesture.kind).toBe('duplicate-pending');
    expect(controller.getState().nodes).toHaveLength(1); // 起手不克隆
    // 拖动中松开 Alt（modifiers 无 alt）——副本照旧跟手
    controller.dispatchInput({ type: 'pointer-move', x: 120, y: 64, modifiers: noMod });
    const afterMove = controller.getSelectionState();
    expect(afterMove.gesture).toMatchObject({ kind: 'drag', duplicate: true });
    expect(controller.getState().nodes).toHaveLength(2);
    const copyId = [...afterMove.selected][0]!;
    expect(copyId).not.toBe('a');
    expect(controller.getState().nodes.find((n) => n.id === copyId)).toMatchObject({
      x: 40,
      y: 40,
    });
    expect(controller.getState().nodes.find((n) => n.id === 'a')).toMatchObject({ x: 0, y: 0 });
    controller.dispatchInput({ type: 'pointer-up', x: 120, y: 64, modifiers: noMod });
    expect(controller.getSelectionState().gesture.kind).toBe('idle');
    expect(controller.undo()).toBe(true); // 手势只入一张快照
    expect(controller.getState().nodes).toEqual([expect.objectContaining({ id: 'a', x: 0, y: 0 })]);
  });

  it('完整组随 Alt 拖拽复制：越阈后组框与成员一起跟手，原组不动', () => {
    const initial: CanvasGraphState = {
      nodes: [
        { id: 'a', typeId: 'step', x: 0, y: 0, data: {} },
        { id: 'b', typeId: 'step', x: 200, y: 0, data: {} },
      ],
      edges: [],
      groups: [{ id: 'g1', memberIds: ['a', 'b'], x: -20, y: -20, width: 400, height: 88 }],
      subgraphs: [],
    };
    const controller = singleNodeController(initial);
    controller.dispatchInput({ type: 'pointer-down', x: 80, y: 24, button: 0, modifiers: noMod });
    controller.dispatchInput({ type: 'pointer-up', x: 80, y: 24, modifiers: noMod });
    controller.dispatchInput({
      type: 'pointer-down',
      x: 280,
      y: 24,
      button: 0,
      modifiers: ['ctrl'],
    });
    controller.dispatchInput({ type: 'pointer-up', x: 280, y: 24, modifiers: noMod });
    // 组框留白处（-10,-10）起手——命中组框而非成员节点
    controller.dispatchInput({
      type: 'pointer-down',
      x: -10,
      y: -10,
      button: 0,
      modifiers: ['alt'],
    });
    expect(controller.getState().nodes).toHaveLength(2); // 待定：未克隆
    expect(controller.getState().groups).toHaveLength(1);
    expect(controller.getSelectionState().gesture.kind).toBe('duplicate-pending');
    controller.dispatchInput({ type: 'pointer-move', x: 20, y: 20, modifiers: noMod });
    expect(controller.getState().nodes).toHaveLength(4);
    expect(controller.getState().groups).toHaveLength(2);
    const [originalGroup, copiedGroup] = controller.getState().groups;
    expect(originalGroup).toMatchObject({ id: 'g1', memberIds: ['a', 'b'], x: -20, y: -20 });
    expect(copiedGroup?.id).not.toBe('g1');
    expect(copiedGroup?.memberIds).toHaveLength(2);
    expect(copiedGroup).toMatchObject({ x: 10, y: 10 });
    const copiedIds = copiedGroup?.memberIds ?? [];
    expect(controller.getState().nodes.find((n) => n.id === copiedIds[0])).toMatchObject({
      x: 30,
      y: 30,
    });
    expect(controller.getState().nodes.find((n) => n.id === copiedIds[1])).toMatchObject({
      x: 230,
      y: 30,
    });
    controller.dispatchInput({ type: 'pointer-up', x: 20, y: 20, modifiers: noMod });
  });

  it('只读姿态拦截手势（不克隆不移动）；程序化 duplicateSelection 仍放行', () => {
    const controller = singleNodeController();
    selectA(controller);
    controller.setReadOnly(true);
    const graph = controller.getState();
    controller.dispatchInput({
      type: 'pointer-down',
      x: 80,
      y: 24,
      button: 0,
      modifiers: ['alt'],
    });
    controller.dispatchInput({ type: 'pointer-move', x: 120, y: 64, modifiers: noMod });
    controller.dispatchInput({ type: 'pointer-up', x: 120, y: 64, modifiers: noMod });
    expect(controller.getState()).toBe(graph);
    expect(controller.getState().nodes).toHaveLength(1);
    expect(controller.duplicateSelection()?.size).toBe(1); // 程序面恒放行
    expect(controller.getState().nodes).toHaveLength(2);
  });
});

describe('fl:duplicate 命令（票 03）', () => {
  it('默认 Mod+D（ctrl 位）绑定；绑定存档往返可序列化', () => {
    const controller = singleNodeController();
    const binding = controller.commands.match(
      { key: 'd', ctrl: true, alt: false, shift: false },
      'canvas',
    );
    expect(binding?.commandId).toBe('fl:duplicate');
    const parsed = parseKeyBindings(serializeKeyBindings(controller.commands.bindings()));
    expect(parsed?.some((b) => b.commandId === 'fl:duplicate')).toBe(true);
  });

  it('执行同一复制路径（默认偏移）；只读按 id 拦命令', () => {
    const controller = singleNodeController();
    selectA(controller);
    expect(controller.commands.executeCommand('fl:duplicate')).toBe(true);
    expect(controller.getState().nodes).toHaveLength(2);
    const copyId = controller.getState().nodes[1]!.id;
    expect(controller.getState().nodes[1]).toMatchObject({
      x: PASTE_OFFSET_PX,
      y: PASTE_OFFSET_PX,
    });
    expect(controller.getSelectionState().selected).toEqual(new Set([copyId]));
    controller.setReadOnly(true);
    expect(controller.commands.executeCommand('fl:duplicate')).toBe(false);
    expect(controller.getState().nodes).toHaveLength(2);
  });
});
