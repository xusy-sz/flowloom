/** 低配档宿主内容槽夹具（票 17，spec §4.16）：独立注册表/图/挂载器——票 20 的
 * lod-view 夹具原样不动（存量 LOD 用例零改动）。三型覆盖槽判定矩阵：thumb=
 * content 型声明 lowTier:'content'、still=content 型缺省 block、plain=default 型
 * 声明 content（槽只属于内容档，按 block）。 */
import { flushSync, mount, unmount } from 'svelte';
import { createNodeRegistry } from '../src/kernel/registry';
import type { CanvasGraphState, CanvasViewport, Size } from '../src/kernel/index';
import type { CanvasViewProps } from '../src/svelte/canvas-props';
import type { LodProp } from '../src/svelte/lod-props';
import type { NodeComponent } from '../src/svelte/node-components';
import { createCanvasController, type CanvasController } from '../src/svelte/controller';
import CanvasView from '../src/svelte/CanvasView.svelte';

/** 1280×800（与票 20 验收口径同尺寸）。 */
export const LOW_TIER_SIZE: Size = { width: 1280, height: 800 };

export function lowTierRegistry() {
  return createNodeRegistry([
    {
      typeId: 'thumb',
      label: '缩略',
      chrome: 'content',
      lowTier: 'content',
      defaultSize: { width: 320, height: 240 },
      inputs: [],
      outputs: [],
    },
    {
      typeId: 'still',
      label: '默认块',
      chrome: 'content',
      defaultSize: { width: 320, height: 240 },
      inputs: [],
      outputs: [],
    },
    {
      typeId: 'plain',
      label: '普通',
      lowTier: 'content',
      inputs: [],
      outputs: [],
    },
  ]);
}

/** 三节点横排（scale 0.2 下屏幕盒 64×48：t 0..64 / s 80..144 / p 160..224）。 */
export function lowTierGraph(): CanvasGraphState {
  return {
    nodes: [
      { id: 't', typeId: 'thumb', x: 0, y: 0, data: { caption: 't' } },
      { id: 's', typeId: 'still', x: 400, y: 0, data: {} },
      { id: 'p', typeId: 'plain', x: 800, y: 0, data: {} },
    ],
    edges: [],
    groups: [],
    subgraphs: [],
  };
}

export interface LowTierViewOptions {
  graph?: CanvasGraphState;
  lod?: LodProp;
  viewport?: CanvasViewport;
  nodeComponents?: Record<string, NodeComponent>;
  readOnly?: boolean;
}

export interface MountedLowTier {
  controller: CanvasController;
  target: HTMLElement;
  node(id: string): HTMLElement | null;
  lodOf(id: string): string | null;
  probeOf(id: string): HTMLElement | null;
  teardown(): void;
}

/** 挂 CanvasView + 发布尺寸（viewSize 槽直写；生产发布路已有专测）。 */
export function mountLowTier(options: LowTierViewOptions = {}): MountedLowTier {
  const controller = createCanvasController({
    registry: lowTierRegistry(),
    initialGraph: options.graph ?? lowTierGraph(),
    ...(options.viewport === undefined ? {} : { initialViewport: options.viewport }),
  });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props: Record<string, unknown> = { controller };
  if (options.lod !== undefined) props.lod = options.lod;
  if (options.nodeComponents !== undefined) props.nodeComponents = options.nodeComponents;
  if (options.readOnly !== undefined) props.readOnly = options.readOnly;
  const instance = mount(CanvasView, { target, props: props as unknown as CanvasViewProps });
  flushSync();
  controller.viewSize.set(LOW_TIER_SIZE);
  flushSync();
  return {
    controller,
    target,
    node: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`),
    lodOf: (id) =>
      target.querySelector(`.fl-node[data-fl-node="${id}"]`)?.getAttribute('data-fl-lod') ?? null,
    probeOf: (id) => target.querySelector(`[data-fl-lod-content="${id}"]`),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}
