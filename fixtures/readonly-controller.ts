/** 测试夹具（票 14）：只读姿态 controller 缝的共享夹具——图/注册表/事件构造/
 * 通知计数（两测试文件同源，避免各抄一份）。a.src(0,0)/b.dst(300,0)/c.dst(600,0)；
 * e1: a.out→b.in（seedReroute=预置中继点）。端口锚点：out=(x+160,34)/in=(x,34)
 * ——默认 160×48。 */
import type { CanvasGraphState, ModifierKey } from '../src/kernel/types';
import { createNodeRegistry } from '../src/kernel/registry';
import { createCanvasController } from '../src/svelte/controller';

/** src 只出/dst 只入。 */
export function readonlyRegistry() {
  return createNodeRegistry([
    { typeId: 'src', label: '源', inputs: [], outputs: [{ portId: 'out', label: '出' }] },
    { typeId: 'dst', label: '汇', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
  ]);
}

export function readonlyGraph(seedReroute = false): CanvasGraphState {
  return {
    nodes: [
      { id: 'a', typeId: 'src', x: 0, y: 0, data: {} },
      { id: 'b', typeId: 'dst', x: 300, y: 0, data: {} },
      { id: 'c', typeId: 'dst', x: 600, y: 0, data: {} },
    ],
    edges: [
      {
        id: 'e1',
        from: { nodeId: 'a', portId: 'out' },
        to: { nodeId: 'b', portId: 'in' },
        ...(seedReroute ? { reroutes: [{ x: 235, y: 90 }] } : {}),
      },
    ],
    groups: [],
    subgraphs: [],
  };
}

export function makeController(seedReroute = false) {
  return createCanvasController({
    registry: readonlyRegistry(),
    initialGraph: readonlyGraph(seedReroute),
  });
}

export type ReadonlyController = ReturnType<typeof makeController>;

export const noMod: ModifierKey[] = [];
export const ctrlMod: ModifierKey[] = ['ctrl'];

export const down = (x: number, y: number, modifiers: ModifierKey[] = noMod) =>
  ({ type: 'pointer-down', x, y, button: 0, modifiers }) as const;
export const move = (x: number, y: number) =>
  ({ type: 'pointer-move', x, y, modifiers: noMod }) as const;
export const up = (x: number, y: number) =>
  ({ type: 'pointer-up', x, y, modifiers: noMod }) as const;
export const key = (k: string) => ({ type: 'key-down', key: k, modifiers: noMod }) as const;
export const keyUp = (k: string) => ({ type: 'key-up', key: k, modifiers: noMod }) as const;
export const wheel = (x: number, y: number, deltaY: number) =>
  ({ type: 'wheel', x, y, deltaY, modifiers: noMod }) as const;

/** 中心点选（默认 160×48）：x=节点 x+80、y=24。 */
export function click(controller: ReadonlyController, x: number, y: number, ctrl = false): void {
  controller.dispatchInput(down(x, y, ctrl ? ctrlMod : noMod));
  controller.dispatchInput(up(x, y));
}

export function notificationCounter(controller: ReadonlyController): () => number {
  let fired = 0;
  controller.subscribe(() => (fired += 1));
  return () => fired;
}
