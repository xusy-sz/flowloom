/** 视口剔除挂载缝夹具（票 15）：jsdom 下挂 CanvasView、发布画布尺寸、读挂载计数。
 * 尺寸走 controller.viewSize 槽直写（生产发布路 attachViewSizePublish 另有测试——
 * 此处只测剔除对「已发布尺寸」的响应；槽订阅即现值校正）。 */
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../src/kernel/index';
import type { CanvasGraphState, Size } from '../src/kernel/index';
import type { AnimationConfig } from '../src/kernel/animation';
import { createNodeRegistry } from '../src/kernel/registry';
import type { CullOptions } from '../src/svelte/canvas-props';
import { createCanvasController, type CanvasController } from '../src/svelte/controller';
import type { FocusSet } from '../src/svelte/focus-props';
import CanvasView from '../src/svelte/CanvasView.svelte';

/** 票 15 验收口径：1280×800、scale=1、overscan=200。 */
export const CULL_SIZE: Size = { width: 1280, height: 800 };
export const CULL_OVERSCAN = 200;

export function stepRegistry() {
  return createNodeRegistry([
    {
      typeId: 'step',
      label: '步骤',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
  ]);
}

/** 默认基线：a(10,10)/b(300,10) 可见；e1=a→b；远区 c(3000,3000)/d(3200,3000)+e2。 */
export function baselineGraph(): CanvasGraphState {
  let g = createGraph();
  for (const [id, x, y] of [
    ['a', 10, 10],
    ['b', 300, 10],
    ['c', 3000, 3000],
    ['d', 3200, 3000],
  ] as const) {
    g = addNode(g, { id, typeId: 'step', x, y, data: {} });
  }
  g = addEdge(g, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  return addEdge(g, {
    id: 'e2',
    from: { nodeId: 'c', portId: 'out' },
    to: { nodeId: 'd', portId: 'in' },
  });
}

/** 5000 节点网格（25 列×200px；行距 120px）——行数 200，全部在图模型里。 */
export function gridGraph(count = 5000): CanvasGraphState {
  const nodes = Array.from({ length: count }, (_, i) => ({
    id: `n${i}`,
    typeId: 'step',
    x: (i % 25) * 200,
    y: Math.floor(i / 25) * 120,
    data: {},
  }));
  return { nodes, edges: [], groups: [], subgraphs: [] };
}

export interface MountedCulled {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  registered: number;
  mountedNodeCount(): number;
  mountedEdgeCount(): number;
  node(id: string): HTMLElement | null;
  edge(id: string): SVGPathElement | null;
  groups(): Element[];
  teardown(): void;
}

export interface MountCulledOptions {
  graph?: CanvasGraphState;
  cull?: boolean | CullOptions;
  size?: Size;
  animation?: AnimationConfig;
  /** 聚焦集（07 呈现通道；与剔除正交面用）。 */
  focus?: FocusSet;
  /** 不发布尺寸（fail-open 面：viewSize 未发布/0×0）。 */
  publishSize?: boolean;
}

/** 挂 CanvasView + 发布尺寸（缺省票 15 验收口径）。 */
export function mountCulled(options: MountCulledOptions = {}): MountedCulled {
  const registry = stepRegistry();
  const graph = options.graph ?? baselineGraph();
  const controller = createCanvasController({ registry, initialGraph: graph });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = {
    controller,
    ...(options.cull === undefined ? {} : { cull: options.cull }),
    ...(options.animation === undefined ? {} : { animation: options.animation }),
    ...(options.focus === undefined ? {} : { focus: options.focus }),
  };
  const instance = mount(CanvasView, { target, props });
  const canvas = target.querySelector('.fl-canvas') as HTMLElement;
  flushSync(); // 挂载效应先落（attachViewSizePublish 发布 0×0），再覆盖测试尺寸
  const size = options.size ?? CULL_SIZE;
  if (options.publishSize !== false) controller.viewSize.set(size);
  flushSync();
  return {
    controller,
    target,
    canvas,
    registered: graph.nodes.length,
    mountedNodeCount: () => Number(canvas.getAttribute('data-fl-mounted-node-count') ?? -1),
    mountedEdgeCount: () =>
      Number(target.querySelector('.fl-edges')?.getAttribute('data-fl-mounted-edge-count') ?? -1),
    node: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`),
    edge: (id) => target.querySelector(`[data-fl-edge="${id}"]`),
    groups: () => [...target.querySelectorAll('.fl-group')],
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 视口写入 + 渲染冲刷（平移到另一区域/回基线）。 */
export function panTo(
  controller: CanvasController,
  offsetX: number,
  offsetY: number,
  scale = 1,
): void {
  controller.setViewport({ scale, offsetX, offsetY });
  flushSync();
}
