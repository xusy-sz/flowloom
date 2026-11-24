/** 缩放档挂载缝夹具（票 20）：jsdom 下挂 CanvasView、发布画布尺寸、读节点实际档
 * 与边配件读数。尺寸走 controller.viewSize 槽直写（生产发布路另有测试——此处只
 * 测 LOD 对「已发布尺寸 + 视口缩放」的响应）。 */
import { flushSync, mount, unmount } from 'svelte';
import { createNodeRegistry } from '../src/kernel/registry';
import type {
  CanvasEdge,
  CanvasGraphState,
  CanvasNode,
  CanvasViewport,
  EdgeShape,
  Size,
} from '../src/kernel/index';
import type { AnimationConfig } from '../src/kernel/animation';
import type { CanvasViewProps } from '../src/svelte/canvas-props';
import type { FocusSet } from '../src/svelte/focus-props';
import type { LodProp } from '../src/svelte/lod-props';
import type { NodeComponent } from '../src/svelte/node-components';
import type { NodeState } from '../src/svelte/node-states';
import { createCanvasController, type CanvasController } from '../src/svelte/controller';
import CanvasView from '../src/svelte/CanvasView.svelte';

/** 票 20 验收口径：1280×800（缩放档测试另设 scale）。 */
export const LOD_SIZE: Size = { width: 1280, height: 800 };

/** 三种节点型：content（内容组件）/ 三段形（widget 行+端口行）/ 纯标题条。 */
export function lodRegistry() {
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
    {
      typeId: 'step',
      label: '步骤',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
  ]);
}

/** 单节点图（缺省 content 型在 0,0）。 */
export function singleGraph(
  typeId = 'shot',
  over: Partial<CanvasNode> = {},
  edges: CanvasEdge[] = [],
): CanvasGraphState {
  return {
    nodes: [{ id: 'a', typeId, x: 0, y: 0, data: { caption: 'x', tune: 1 }, ...over }],
    edges,
    groups: [],
    subgraphs: [],
  };
}

/** 双节点小图：content 型 a + 三段形（widget）b（不传 lod 的既有 DOM 对照面）。 */
export function mixedGraph(): CanvasGraphState {
  return {
    nodes: [
      { id: 'a', typeId: 'shot', x: 0, y: 0, data: { caption: 'x' } },
      { id: 'b', typeId: 'gadget', x: 400, y: 0, data: { tune: 1 } },
    ],
    edges: [],
    groups: [],
    subgraphs: [],
  };
}

/** 3000 节点网格（60×50；x 步 200 / y 步 120）+ 行内右手边边与每 5 个一条纵向边；
 * e0 带一个中继点（低配档中继点/桥退化面）。 */
export function bigGraph(count = 3000): CanvasGraphState {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
  const cols = 60;
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const typeId = i % 3 === 0 ? 'shot' : i % 3 === 1 ? 'gadget' : 'step';
    nodes.push({
      id: `n${i}`,
      typeId,
      x: col * 200,
      y: row * 120,
      data: { caption: 'x', tune: 1 },
    });
    if (col < cols - 1) {
      edges.push({
        id: `e${i}`,
        from: { nodeId: `n${i}`, portId: 'out' },
        to: { nodeId: `n${i + 1}`, portId: 'in' },
      });
    }
    if (row > 0 && i % 5 === 0) {
      edges.push({
        id: `v${i}`,
        from: { nodeId: `n${i - cols}`, portId: 'out' },
        to: { nodeId: `n${i}`, portId: 'in' },
      });
    }
  }
  if (edges[0] !== undefined) edges[0] = { ...edges[0], reroutes: [{ x: 100, y: -20 }] };
  return { nodes, edges, groups: [], subgraphs: [] };
}

/** X 交叉图（边 id 大者 e2 在相交时跳）。 */
export function crossGraph(): CanvasGraphState {
  const at = (id: string, x: number, y: number): CanvasNode => ({
    id,
    typeId: 'step',
    x,
    y,
    data: {},
  });
  return {
    nodes: [at('a', 0, 0), at('b', 300, 200), at('c', 0, 200), at('d', 300, 0)],
    edges: [
      {
        id: 'e1',
        from: { nodeId: 'a', portId: 'out' },
        to: { nodeId: 'b', portId: 'in' },
      },
      {
        id: 'e2',
        from: { nodeId: 'c', portId: 'out' },
        to: { nodeId: 'd', portId: 'in' },
      },
    ],
    groups: [],
    subgraphs: [],
  };
}

export interface MountedLod {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  node(id: string): HTMLElement | null;
  lodOf(id: string): string | null;
  edgesSvg(): SVGSVGElement | null;
  edge(id: string): SVGPathElement | null;
  teardown(): void;
}

export interface MountLodOptions {
  graph?: CanvasGraphState;
  lod?: LodProp;
  cull?: boolean;
  viewSize?: Size;
  viewport?: CanvasViewport;
  nodeComponents?: Record<string, NodeComponent>;
  nodeStates?: Record<string, NodeState>;
  focus?: FocusSet;
  readOnly?: boolean;
  edgeJump?: boolean;
  edgeShape?: EdgeShape;
  animation?: AnimationConfig;
}

/** 视图不消费的夹具输入（不往 CanvasView 透传）。 */
const MOUNT_LOCAL_KEYS = new Set(['graph', 'viewSize', 'viewport']);

/** 只把已提供的公共 props 透传（undefined 键不出现——与既有夹具的按需展开同形）。 */
function viewPropsOf(
  options: MountLodOptions,
  controller: CanvasController,
): Record<string, unknown> {
  const props: Record<string, unknown> = { controller };
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && !MOUNT_LOCAL_KEYS.has(key)) props[key] = value;
  }
  return props;
}

/** 挂 CanvasView + 发布尺寸（缺省 1280×800；scale 由 viewport 选项控制）。 */
export function mountLodView(options: MountLodOptions = {}): MountedLod {
  const controller = createCanvasController({
    registry: lodRegistry(),
    initialGraph: options.graph ?? singleGraph('gadget'),
    ...(options.viewport === undefined ? {} : { initialViewport: options.viewport }),
  });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, {
    target,
    props: viewPropsOf(options, controller) as unknown as CanvasViewProps,
  });
  const canvas = target.querySelector('.fl-canvas') as HTMLElement;
  flushSync();
  controller.viewSize.set(options.viewSize ?? LOD_SIZE);
  flushSync();
  return {
    controller,
    target,
    canvas,
    node: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`),
    lodOf: (id) =>
      target.querySelector(`.fl-node[data-fl-node="${id}"]`)?.getAttribute('data-fl-lod') ?? null,
    edgesSvg: () => target.querySelector('.fl-edges'),
    edge: (id) => target.querySelector(`[data-fl-edge="${id}"]`),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 视口写入 + 渲染冲刷（切档往返用）。 */
export function setScale(controller: CanvasController, scale: number): void {
  controller.setViewport({ scale, offsetX: 0, offsetY: 0 });
  flushSync();
}

/** 画布本地坐标点选/框选（jsdom rect 全零：client 即画布本地坐标）。 */
export function clickAt(target: HTMLElement, x: number, y: number): void {
  const canvas = target.querySelector('.fl-canvas') as HTMLElement;
  for (const type of ['pointerdown', 'pointerup']) {
    canvas.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }),
    );
  }
  flushSync();
}
