/** 测试夹具（票 14）：CanvasView 只读姿态挂载缝的共享夹具——注册表/图/挂载/
 * 真事件点火（jsdom 无 PointerEvent/DragEvent 构造器，MouseEvent/Event 携同型
 * 字段足够；既有 Placement/Title 测试先例）。两测试文件同源，不各抄一份。 */
import { flushSync, mount, unmount } from 'svelte';
import type { CanvasGraphState, CanvasNode } from '../src/kernel/index';
import { createNodeRegistry } from '../src/kernel/registry';
import { createCanvasController } from '../src/svelte/controller';
import type { CanvasController } from '../src/svelte/controller-types';
import type { CanvasViewProps } from '../src/svelte/canvas-props';
import CanvasView from '../src/svelte/CanvasView.svelte';
import PropertiesPanel from '../src/svelte/PropertiesPanel.svelte';
import SelectionToolbox from '../src/svelte/SelectionToolbox.svelte';

export const registry = createNodeRegistry([
  {
    typeId: 'gadget',
    label: '参数器',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
    widgets: [
      { name: 'tune', kind: 'number', label: '调节' },
      { name: 'note', kind: 'text', label: '备注' },
    ],
  },
  {
    typeId: 'custom',
    label: '自定义',
    inputs: [],
    outputs: [],
    widgets: [{ name: 'hue', kind: 'color' }],
  },
  {
    typeId: 'shot',
    label: '截图',
    chrome: 'content',
    defaultSize: { width: 320, height: 240 },
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [],
    widgets: [{ name: 'caption', kind: 'text', label: '说明' }],
  },
  { typeId: 'plain', label: '朴素', inputs: [], outputs: [] },
]);

/** 节点字面量（at=[x,y]——四参收口；data 缺省 {}）。 */
export function node(
  id: string,
  typeId: string,
  at: readonly [number, number],
  data: Record<string, unknown> = {},
): CanvasNode {
  return { id, typeId, x: at[0], y: at[1], data };
}

/** g.gadget(10,10)/p.plain(300,10)/s.shot(600,10)；e1=g.out→s.in。 */
export function baseGraph(): CanvasGraphState {
  return {
    nodes: [
      node('g', 'gadget', [10, 10], { tune: 5, note: '草稿' }),
      node('p', 'plain', [300, 10]),
      node('s', 'shot', [600, 10]),
    ],
    edges: [{ id: 'e1', from: { nodeId: 'g', portId: 'out' }, to: { nodeId: 's', portId: 'in' } }],
    groups: [],
    subgraphs: [],
  };
}

export interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  teardown: () => void;
}

export interface MountOptions {
  graph?: CanvasGraphState;
  extra?: Partial<CanvasViewProps>;
  panel?: boolean;
  toolbox?: boolean;
}

export function mountView(o: MountOptions = {}): Mounted {
  const controller = createCanvasController({ registry, initialGraph: o.graph ?? baseGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller, ...o.extra } });
  const extras = [
    ...(o.panel ? [mount(PropertiesPanel, { target, props: { controller } })] : []),
    ...(o.toolbox ? [mount(SelectionToolbox, { target, props: { controller } })] : []),
  ];
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    teardown: () => {
      unmount(instance);
      for (const extra of extras) unmount(extra);
      target.remove();
    },
  };
}

export function firePointer(el: HTMLElement, type: string, init: MouseEventInit): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

export function clickCanvas(f: Mounted, x: number, y: number): void {
  firePointer(f.canvas, 'pointerdown', { button: 0, clientX: x, clientY: y });
  firePointer(f.canvas, 'pointerup', { clientX: x, clientY: y });
  flushSync();
}

export function dblClick(f: Mounted, x: number, y: number): void {
  f.canvas.dispatchEvent(
    new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
  );
  flushSync();
}

export function rightClick(f: Mounted, x: number, y: number): void {
  firePointer(f.canvas, 'contextmenu', { button: 2, clientX: x, clientY: y });
  flushSync();
}

export interface DragInit {
  payload?: Record<string, string>;
  clientX?: number;
  clientY?: number;
}

export function fireDrag(el: HTMLElement, type: 'dragover' | 'drop', init: DragInit = {}): boolean {
  const payload = init.payload ?? {};
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'clientX', { value: init.clientX ?? 0 });
  Object.defineProperty(ev, 'clientY', { value: init.clientY ?? 0 });
  Object.defineProperty(ev, 'dataTransfer', {
    value: {
      get types() {
        return Object.keys(payload);
      },
      getData: (mime: string) => payload[mime] ?? '',
      setData() {
        /* 画布侧只读 */
      },
      dropEffect: 'none',
    },
  });
  return el.dispatchEvent(ev);
}

export const nodeBox = (f: Mounted, id: string) =>
  f.target.querySelector(`.fl-node[data-fl-node="${id}"]`);

export const controlOf = (f: Mounted, id: string, name: string) =>
  nodeBox(f, id)?.querySelector(`[data-fl-widget="${name}"] input`) as HTMLInputElement | null;

export function setWidgetValue(input: HTMLInputElement, value: string): void {
  Object.defineProperty(input, 'value', { value, configurable: true, writable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  flushSync();
}

export function flip(f: Mounted, readOnly: boolean): void {
  f.controller.setReadOnly(readOnly);
  flushSync();
}
