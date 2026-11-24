/** 抬升查看挂载缝夹具（票 22）：jsdom 下挂 CanvasView + 发布画布尺寸（缺省
 * 1280×800）、按需开 lift/readOnly/lod/cull/动画关档；read 面=卡片/背板/节点根。 */
import { flushSync, mount, unmount } from 'svelte';
import { createNodeRegistry } from '../src/kernel/registry';
import type { CanvasGraphState, CanvasNode, CanvasViewport, Size } from '../src/kernel/index';
import type { AnimationConfig } from '../src/kernel/animation';
import type { CanvasViewProps } from '../src/svelte/canvas-props';
import type { LiftProp } from '../src/svelte/lift-props';
import type { LodProp } from '../src/svelte/lod-props';
import type { NodeComponent } from '../src/svelte/node-components';
import { createCanvasController, type CanvasController } from '../src/svelte/controller';
import CanvasView from '../src/svelte/CanvasView.svelte';
import LiftContentProbe from './LiftContentProbe.svelte';

export const LIFT_VIEW_SIZE: Size = { width: 1280, height: 800 };

export function liftRegistry() {
  return createNodeRegistry([
    {
      typeId: 'shot',
      label: '截图',
      chrome: 'content',
      defaultSize: { width: 320, height: 240 },
      color: '#0ea5e9',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
    {
      typeId: 'gadget',
      label: '参数器',
      color: '#2563eb',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
      widgets: [{ name: 'tune', kind: 'number', label: '调' }],
    },
    { typeId: 'step', label: '步骤', inputs: [], outputs: [] },
  ]);
}

export function contentNode(id: string, x: number, y: number, over: Partial<CanvasNode> = {}) {
  // 320×204：内容区 320×180 = 16:9（几何钉子 560×347 / 560×315）
  return {
    id,
    typeId: 'shot',
    x,
    y,
    width: 320,
    height: 204,
    data: {},
    ...over,
  } satisfies CanvasNode;
}

/** 三节点图：content a(0,0)/b(0,300)（16:9 内容）+ 默认档 c(400,0)。 */
export function liftGraph(): CanvasGraphState {
  return {
    nodes: [
      contentNode('a', 0, 0, { data: { 'fl:title': '甲' } }),
      contentNode('b', 0, 300),
      { id: 'c', typeId: 'step', x: 400, y: 0, data: {} },
    ],
    edges: [],
    groups: [],
    subgraphs: [],
  };
}

export interface MountLiftOptions {
  graph?: CanvasGraphState;
  lift?: LiftProp;
  readOnly?: boolean;
  animation?: AnimationConfig;
  lod?: LodProp;
  cull?: boolean;
  viewSize?: Size;
  viewport?: CanvasViewport;
  nodeComponents?: Record<string, NodeComponent>;
}

export interface MountedLift {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  node(id: string): HTMLElement | null;
  card(): HTMLElement | null;
  backdrop(): HTMLElement | null;
  probe(inside?: HTMLElement | null): HTMLElement | null;
  teardown(): void;
}

/** 视图不消费的夹具输入（不往 CanvasView 透传）。 */
const MOUNT_LOCAL_KEYS = new Set(['graph', 'viewSize', 'viewport']);

/** 只透传已提供的公共 props（undefined 键不出现）。 */
function viewPropsOf(options: MountLiftOptions, controller: CanvasController) {
  const props: Record<string, unknown> = { controller };
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && !MOUNT_LOCAL_KEYS.has(key)) props[key] = value;
  }
  return props as unknown as CanvasViewProps;
}

/** 挂 CanvasView + 发布尺寸；缺省内容组件=计数探针。 */
export function mountLiftView(options: MountLiftOptions = {}): MountedLift {
  const controller = createCanvasController({
    registry: liftRegistry(),
    initialGraph: options.graph ?? liftGraph(),
    ...(options.viewport === undefined ? {} : { initialViewport: options.viewport }),
  });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = {
    ...viewPropsOf(options, controller),
    nodeComponents: options.nodeComponents ?? { shot: LiftContentProbe },
  };
  const instance = mount(CanvasView, { target, props });
  flushSync();
  controller.viewSize.set(options.viewSize ?? LIFT_VIEW_SIZE);
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas') as HTMLElement,
    node: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`),
    card: () => target.querySelector('[data-fl-lift]'),
    backdrop: () => target.querySelector('[data-fl-lift-backdrop]'),
    probe: (inside = target) => inside?.querySelector('[data-fl-lift-probe]') ?? null,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 画布本地坐标点选（jsdom rect 全零：client 即画布本地坐标）。 */
export function clickAt(target: HTMLElement, x: number, y: number, ctrl = false): void {
  const canvas = target.querySelector('.fl-canvas') as HTMLElement;
  for (const type of ['pointerdown', 'pointerup']) {
    canvas.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: x,
        clientY: y,
        ctrlKey: ctrl,
      }),
    );
  }
  flushSync();
}

export function dblClickAt(target: HTMLElement, x: number, y: number): void {
  const canvas = target.querySelector('.fl-canvas') as HTMLElement;
  canvas.dispatchEvent(
    new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
  );
  flushSync();
}

export function fireKeyOn(el: HTMLElement, init: KeyboardEventInit): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  flushSync();
}

export function fireWheelOn(el: HTMLElement, deltaY = 120): void {
  el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY }));
  flushSync();
}
