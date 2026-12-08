// 只读姿态的内核交互机世界参数（票 14）：SelectionWorld/LinkWorld 的 readOnly
// 显式字段——机保持纯函数、controller 旁挂槽经派发环贯入。选择机=选中不落拖动、
// 框选照旧、Delete 忽略、Escape 照旧；连线机=端口按压不起手势（落选区机）；
// reroute 机=边路径/中继点按压 consumed 无动作（不落选区机）。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from './registry';
import { initialSelectionMachineState, reduceSelectionEvent } from './selection';
import { initialLinkMachineState, reduceLinkEvent } from './link';
import { initialRerouteMachineState, reduceRerouteEvent } from './reroute';
import type { CanvasGraphState, ModifierKey } from './types';

const registry = createNodeRegistry([
  { typeId: 'src', label: '源', inputs: [], outputs: [{ portId: 'out', label: '出' }] },
  { typeId: 'dst', label: '汇', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
]);

const graph: CanvasGraphState = {
  nodes: [
    { id: 'a', typeId: 'src', x: 0, y: 0, data: {} },
    { id: 'b', typeId: 'dst', x: 300, y: 0, data: {} },
  ],
  edges: [{ id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } }],
  groups: [],
  subgraphs: [],
};

const viewport = { scale: 1, offsetX: 0, offsetY: 0 };
const noMod: ModifierKey[] = [];

function selectionWorld(readOnly: boolean) {
  return { graph, viewport, registry, subgraphs: graph.subgraphs, readOnly };
}

function linkWorld(readOnly: boolean) {
  return { ...selectionWorld(readOnly) };
}

const pointerDown = (x: number, y: number) =>
  ({ type: 'pointer-down', x, y, button: 0, modifiers: noMod }) as const;
const pointerMove = (x: number, y: number) =>
  ({ type: 'pointer-move', x, y, modifiers: noMod }) as const;
const pointerUp = (x: number, y: number) =>
  ({ type: 'pointer-up', x, y, modifiers: noMod }) as const;
const keyDown = (key: string) => ({ type: 'key-down', key, modifiers: noMod }) as const;

describe('kernel 只读·选择机（票 14）', () => {
  it('点节点=选中不落拖动；拖动事件零图写零提交', () => {
    const world = selectionWorld(true);
    const r0 = reduceSelectionEvent(initialSelectionMachineState(), world, pointerDown(80, 24));
    expect(r0.state.selected).toEqual(new Set(['a']));
    expect(r0.state.gesture.kind).toBe('idle');
    expect(r0.graph).toBe(graph);
    const r1 = reduceSelectionEvent(r0.state, world, pointerMove(300, 300));
    expect(r1.state).toBe(r0.state);
    expect(r1.graph).toBe(graph);
    expect(r1.commit).toBe(false);
    const r2 = reduceSelectionEvent(r1.state, world, pointerUp(300, 300));
    expect(r2.graph).toBe(graph);
    expect(r2.commit).toBe(false);
  });

  it('端口点外半圈（节点矩形外）按压仍选中该节点——不当空白清选区', () => {
    const world = selectionWorld(true);
    const r = reduceSelectionEvent(initialSelectionMachineState(), world, pointerDown(163, 34));
    expect(r.state.selected).toEqual(new Set(['a']));
    expect(r.state.gesture.kind).toBe('idle');
    expect(r.graph).toBe(graph);
  });

  it('框选照旧（选区语义不变、图零写）；Delete 忽略；Escape 清选', () => {
    const world = selectionWorld(true);
    let state = reduceSelectionEvent(
      initialSelectionMachineState(),
      world,
      pointerDown(900, 500),
    ).state;
    expect(state.gesture.kind).toBe('box');
    state = reduceSelectionEvent(state, world, pointerMove(-20, -20)).state;
    const boxed = reduceSelectionEvent(state, world, pointerUp(-20, -20));
    expect(boxed.state.selected).toEqual(new Set(['a', 'b']));
    expect(boxed.graph).toBe(graph);
    expect(boxed.commit).toBe(false);
    const del = reduceSelectionEvent(boxed.state, world, keyDown('Delete'));
    expect(del.state).toBe(boxed.state);
    expect(del.graph).toBe(graph);
    expect(del.commit).toBe(false);
    const esc = reduceSelectionEvent(boxed.state, world, keyDown('Escape'));
    expect(esc.state.selected).toEqual(new Set());
  });

  it('可编辑基线零变化：同一事件不传 readOnly 仍起拖动', () => {
    const world = selectionWorld(false);
    const r = reduceSelectionEvent(initialSelectionMachineState(), world, pointerDown(80, 24));
    expect(r.state.gesture.kind).toBe('drag');
  });
});

describe('kernel 只读·连线机（票 14）', () => {
  it('端口按压不起连线手势（事件留给选区机）；零图写', () => {
    const world = linkWorld(true);
    const r = reduceLinkEvent(initialLinkMachineState(), world, pointerDown(160, 34));
    expect(r.state.gesture.kind).toBe('idle');
    expect(r.graph).toBe(graph);
    expect(r.commit).toBe(false);
    const editable = reduceLinkEvent(
      initialLinkMachineState(),
      linkWorld(false),
      pointerDown(160, 34),
    );
    expect(editable.state.gesture.kind).toBe('drag'); // 基线零变化
  });
});

describe('kernel 只读·reroute 机（票 14）', () => {
  it('边路径按压=放行选区机无动作（只读选边=看）：不插点不起拖', () => {
    const r = reduceRerouteEvent(
      initialRerouteMachineState(),
      linkWorld(true),
      pointerDown(235, 34),
    );
    expect(r.consumed).toBeUndefined(); // 不吞：事件落选区机完成边选中（票 13）
    expect(r.state.gesture.kind).toBe('idle');
    expect(r.graph).toBe(graph);
    expect(r.graph.edges[0]?.reroutes).toBeUndefined();
    const editable = reduceRerouteEvent(
      initialRerouteMachineState(),
      linkWorld(false),
      pointerDown(235, 34),
    );
    expect(editable.state.gesture.kind).toBe('pending'); // 可编辑=pending 待定（越阈才插点）
    expect(editable.graph).toBe(graph);
  });

  it('中继点按压=consumed 无动作；节点/端口按压不 consumed（让位语义照旧）', () => {
    const withPoint: CanvasGraphState = {
      ...graph,
      edges: [{ ...graph.edges[0]!, reroutes: [{ x: 235, y: 90 }] }],
    };
    const readOnlyWorld = { ...linkWorld(true), graph: withPoint };
    const dot = reduceRerouteEvent(
      initialRerouteMachineState(),
      readOnlyWorld,
      pointerDown(235, 90),
    );
    expect(dot.consumed).toBe(true);
    expect(dot.graph).toBe(withPoint);
    const node = reduceRerouteEvent(
      initialRerouteMachineState(),
      readOnlyWorld,
      pointerDown(80, 24),
    );
    expect(node.consumed).toBeUndefined();
    expect(node.state.gesture.kind).toBe('idle');
    const port = reduceRerouteEvent(
      initialRerouteMachineState(),
      readOnlyWorld,
      pointerDown(160, 34),
    );
    expect(port.consumed).toBeUndefined();
  });
});
