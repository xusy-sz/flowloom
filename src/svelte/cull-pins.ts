/** 剔除钉住集与节点矩形表（票 15，自 cull.svelte.ts 抽出）：普通 .ts 模块——
 * 这些 Map/Set 每次重算新建、纯一次性容器，不承担响应式职责（放 .svelte.ts 会被
 * svelte/prefer-svelte-reactivity 误报）。钉住口径见 cull.svelte.ts 模块头：
 * 只为正确性钉（读屏锚点/编辑中/手势/动画 run/宿主 pinnedIds）。 */
import { nodeRect, selectionAnchor } from '../kernel/index';
import type { CanvasGraphState, CanvasNode, DefSource, Rect } from '../kernel/index';
import type { RendererAnimationDriver } from './animation-driver';
import type { CullOptions } from './canvas-props';
import type { CanvasController } from './controller';

/** 钉住集两命名空间（节点与边 id 各自独立；宿主 pinnedIds 同时入两处）。 */
export interface PinSets {
  nodes: Set<string>;
  edges: Set<string>;
}

/** 钉住来源读取器（CanvasView 接线层注入——事件时点读当前值）。 */
export interface PinSources {
  controller: CanvasController;
  selection(): ReadonlySet<string>;
  titleEditNodeId(): string | undefined;
  linkOriginNodeId(): string | undefined;
  rerouteEdgeId(): string | undefined;
}

/** 钉住集一趟：宿主点名 → 读屏/编辑/手势 → 动画 run（驱动读取面）。 */
export function collectPins(
  deps: PinSources,
  graph: CanvasGraphState,
  option: true | CullOptions,
): PinSets {
  const pins: PinSets = { nodes: new Set(), edges: new Set() };
  for (const id of hostPinnedIds(option)) {
    pins.nodes.add(id);
    pins.edges.add(id);
  }
  addInteractionPins(pins, deps, graph);
  addDriverPins(pins, deps.controller.animationDriver);
  return pins;
}

/** 交互正确性钉：aria 锚点/标题编辑目标/连线起点入节点集，reroute 边入边集。 */
function addInteractionPins(pins: PinSets, deps: PinSources, graph: CanvasGraphState): void {
  const anchor = selectionAnchor(graph.nodes, deps.selection());
  if (anchor !== undefined) pins.nodes.add(anchor.id);
  addId(pins.nodes, deps.titleEditNodeId());
  addId(pins.nodes, deps.linkOriginNodeId());
  addId(pins.edges, deps.rerouteEdgeId());
}

/** 动画 run 钉：驱动当前 graph run 的新增+退场节点/边（run 结束即空集）。 */
function addDriverPins(pins: PinSets, driver: CanvasController['animationDriver']): void {
  const read = driver as Partial<RendererAnimationDriver> | undefined;
  for (const id of read?.pinnedNodeIds?.() ?? []) pins.nodes.add(id);
  for (const id of read?.pinnedEdgeIds?.() ?? []) pins.edges.add(id);
}

function hostPinnedIds(option: true | CullOptions): readonly string[] {
  return option === true ? [] : (option.pinnedIds ?? []);
}

function addId(target: Set<string>, id: string | undefined): void {
  if (id !== undefined) target.add(id);
}

/** 节点矩形表（id→Rect；全图一遍——长边跨视口时两端矩形也要能度量，09 §3）。 */
export function nodeRectMap(source: DefSource, nodes: readonly CanvasNode[]): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  for (const node of nodes) rects.set(node.id, nodeRect(source, node));
  return rects;
}
