/** 选区交互机（票 04；票 13 增边选中）：空白框选多选、Ctrl/Shift 点选增减、选中集
 * 整体拖动、点未选中节点先独选再单拖、Delete 删除选中集、Escape 清空选区。
 * 票 13 增边集：点边=替换选中（节点清空）、Ctrl/Shift 点边=增减选且保留节点选区
 * （共存）、点空白/Esc 同时清节点与边；框选仍只选节点（v1 不含边键盘遍历）。
 * 纯 reducer over 抽象输入事件（引擎无关红线；视口机 interaction.ts 的姊妹机——
 * 交互机族住 kernel，DOM 事件归一化仍只在渲染层一处）。
 *
 * 手势级快照粒度策略（本票立策，后续一切拖拽类交互照此）：拖动中每次 pointer-move
 * 产出图效果但 commit=false（门面暂存渲染、不入快照队列）；手势完成事件 commit=true
 * ——一次完整拖动（按下到松开）恰入一张 undo 快照。
 *
 * no-op 同引用契约：事件不产生任何变化时返回原 state/graph 引用（订阅去抖依据）。 */
import type {
  CanvasGraphState,
  CanvasGroup,
  CanvasSubgraph,
  CanvasViewport,
  EdgeShape,
  KernelInputEvent,
} from './types';
import type { NodeRegistry } from './registry';
import type { DuplicateResult } from './duplicate';
import type { NodeLocks } from './locks';
import { hitTestGroup, hitTestNode, hitTestPort, nodesIntersectingRect } from './hittest';
import { moveNodes } from './graph';
import { hittableNodes } from './group-collapse';
import {
  deleteSelectionObjects,
  hitTestSelectableEdge,
  selectEdgeSelection,
} from './edge-selection';
import { boxRect } from './selection-utils';
import { screenToGraph, type Point } from './viewport';

/** DOM button 语义：0=左键（选区手势专用键）。 */
const LEFT_BUTTON = 0;
const ESCAPE_KEY = 'Escape';
const DELETE_KEY = 'Delete';

/** 空边集常量（缺省读面单点；机产出恒带 edges，既有字面量可缺省）。 */
const EMPTY_EDGES: ReadonlySet<string> = new Set<string>();

/** 活动手势：框选（两点图坐标+增选并集基底）或选区拖动（最近图坐标+拖动 id 集）。
 * drag.duplicate=true=Alt 按下时已克隆起手（票 03）：拖动的是副本、原节点留在原地；
 * 拖动中松开 Alt 不取消克隆。与票 08 吸附的优先级：pointer-down 的 Alt 归复制，
 * pointer-move 的 Alt 仍归「临时关吸附」——复制手势在 Alt 按住期不吸附，松开后
 * 副本恢复可吸附；两义按事件相位分层，不抢同一判定位。 */
export type SelectionGesture =
  | { kind: 'idle' }
  | { kind: 'box'; anchor: Point; current: Point; base: ReadonlySet<string> }
  | { kind: 'drag'; last: Point; ids: ReadonlySet<string>; duplicate?: true };

/** 选区机状态：选中节点 id 集（M1 平面集；三层 scope 形留 M2 子图位）+边选中集
 * （票 13）+在途手势。edges 为机产出恒有字段；既有宿主/测试字面量可缺省（缺省
 * 读面按空集——加性兼容，getSelectionState 的边集消费方统一用 `?? EMPTY_EDGES`）。 */
export interface SelectionMachineState {
  selected: ReadonlySet<string>;
  edges?: ReadonlySet<string>;
  gesture: SelectionGesture;
}

/** 初始态：空节点/边选区、无在途手势。 */
export function initialSelectionMachineState(): SelectionMachineState {
  return { selected: new Set(), edges: new Set(), gesture: { kind: 'idle' } };
}

/** reducer 结果：新状态 + 本事件图效果（无效果时与传入同引用）+ 手势完成信号
 * （拖动松开/Delete/Escape 中止拖动）——门面按 commit 分流：true 恰 commit 一张快照。 */
export interface SelectionMachineResult {
  state: SelectionMachineState;
  graph: CanvasGraphState;
  commit: boolean;
}

/** 选区机的图面环境（一包传递——票 21 增 registry/subgraphs：命中矩形=派生尺寸
 * 需词表源；LinkWorld 同构先例，兼合参数红线。locks=结构面锁单[票 36 旁边声明，
 * Delete 过滤面消费；缺省无锁=交互零变化]。readOnly=只读姿态[票 14 旁边声明，
 * 缺省 false=交互零变化]：按压照常改选区但不起拖动、pointer-move 零图写、
 * Delete 忽略；框选与 Escape 照旧——选区是交互态不是图写）。 */
export interface SelectionWorld {
  graph: CanvasGraphState;
  viewport: CanvasViewport;
  registry: NodeRegistry;
  subgraphs?: readonly CanvasSubgraph[];
  locks?: NodeLocks;
  readOnly?: boolean;
  /** 边形状全局缺省（票 13 增：边路径命中跟形状连带——与 reroute 机同一几何源；
   * 缺省 undefined='bezier' 零行为变化）。 */
  edgeShape?: EdgeShape;
  /** Alt 拖拽复制计划（票 03：门面注入零偏移克隆闭包——kernel 仍纯，分配器在门面）。
   * 缺省=不识别 Alt 复制（既有拖动语义零变化）。 */
  duplicate?: (graph: CanvasGraphState, selected: ReadonlySet<string>) => DuplicateResult;
}

/** 派发一个抽象输入事件：迁移手势/选区状态，产出图效果与 commit 信号；纯函数。 */
export function reduceSelectionEvent(
  state: SelectionMachineState,
  world: SelectionWorld,
  event: KernelInputEvent,
): SelectionMachineResult {
  const graph = world.graph;
  switch (event.type) {
    case 'pointer-down':
      return pointerDown(state, world, event);
    case 'pointer-move':
      return pointerMove(state, world, event);
    case 'pointer-up':
      return pointerUp(state, world);
    case 'key-down':
      return keyDown(state, world, event.key);
    default:
      return noOp(state, graph);
  }
}

/** 图回退/重做后的选区修剪：剔除已不存在的节点与边并终止在途手势（选区恒 ⊆ 图）；
 * 实现体住 edge-selection（票 13 双集，本处保留既有导出面）。 */
export { pruneSelectionState as pruneSelection } from './edge-selection';

/** 选区投影/锚点/遍历/框选矩形工具（票 13 抽件守 400 行，见 selection-utils）——
 * 既有导出面自本模块再导出，消费方引用不断。 */
export * from './selection-utils';

/** 无变化返回：state/graph 原引用 + 不 commit（订阅去抖依据）。 */
function noOp(state: SelectionMachineState, graph: CanvasGraphState): SelectionMachineResult {
  return { state, graph, commit: false };
}

/** pointer-down 的图面落点：命中节点 id（无则空白）+图坐标+增选/Alt 手势位。 */
interface DownSpot {
  point: Point;
  additive: boolean;
  /** Alt 按下（票 03）：选中节点/组上=复制起手；与票 08 的 move 相位 Alt 分义。 */
  alt: boolean;
  hitId?: string;
}

function pointerDown(
  state: SelectionMachineState,
  world: SelectionWorld,
  event: Extract<KernelInputEvent, { type: 'pointer-down' }>,
): SelectionMachineResult {
  const { graph, viewport } = world;
  if (event.button !== LEFT_BUTTON) return noOp(state, graph);
  const spot: DownSpot = {
    point: screenToGraph(viewport, event),
    additive: event.modifiers.includes('ctrl') || event.modifiers.includes('shift'),
    alt: event.modifiers.includes('alt'),
    hitId: hitTestNode(viewport, world, hittableNodes(graph), event)?.id,
  };
  if (spot.hitId !== undefined) return downOnNode(state, world, spot, spot.hitId);
  // 端口热区（票 13 起恒测，不只只读）：只读=落该节点（票 14 语义）；可编辑但连线
  // 机未消费（锁定/不可起线）=既有空白面——端口外半圈不落边选中（边从端口锚点起画）。
  const port = hitTestPort(
    viewport,
    { registry: world.registry, nodes: hittableNodes(graph), subgraphs: world.subgraphs },
    event,
  );
  if (port !== undefined) {
    if (world.readOnly) return downOnNode(state, world, spot, port.nodeId);
  } else {
    // 边路径（票 13）：节点/端口之后、组框之前（与 resolveContextHit 层叠序同构）
    const edgeId = hitTestSelectableEdge(world, event);
    if (edgeId !== undefined) return downOnEdge(state, world, spot.additive, edgeId);
  }
  const group = hitTestGroup(viewport, graph.groups, event);
  if (group !== undefined) return downOnGroup(state, world, spot, group);
  return downOnEmpty(state, graph, spot);
}

/** 点边（票 13）：普通=替换整选区（节点清空）、增选键=边集切换且保留节点选区
 * （共存）——语义单源=selectEdgeSelection（与宿主 selectEdge 同一迁移函数）；
 * 不起拖动/不改图（边选中是交互态，pointer-move 无位移路径）。 */
function downOnEdge(
  state: SelectionMachineState,
  world: SelectionWorld,
  additive: boolean,
  edgeId: string,
): SelectionMachineResult {
  const next = selectEdgeSelection(state, world.graph, edgeId, additive);
  return next === undefined
    ? noOp(state, world.graph)
    : { state: next, graph: world.graph, commit: false };
}

/** 点组框（票 09）：普通=成员全选+起整组拖动（复用选区拖动路——moveNodes 的组面
 * 不变量使组框随成员刚性平移）；增选键=成员并入现选不起拖（与点节点增选同构）。
 * 只读（票 14）：成员照常选中，手势落 idle——按压选中、不起拖动。
 * Alt（票 03）：组全体成员已在选区=复制起手（副本组随成员走），否则照旧拖原组。 */
function downOnGroup(
  state: SelectionMachineState,
  world: SelectionWorld,
  spot: DownSpot,
  group: CanvasGroup,
): SelectionMachineResult {
  const graph = world.graph;
  if (spot.additive) {
    const next = new Set(state.selected);
    for (const id of group.memberIds) next.add(id);
    return {
      state: { ...state, selected: next, gesture: { kind: 'idle' } },
      graph,
      commit: false,
    };
  }
  const selected = new Set(group.memberIds);
  if (world.readOnly)
    return {
      state: { selected, edges: EMPTY_EDGES, gesture: { kind: 'idle' } },
      graph,
      commit: false,
    };
  if (group.memberIds.every((id) => state.selected.has(id))) {
    const duplicated = duplicateAtDown(world, state.selected, spot);
    if (duplicated !== undefined) return duplicated;
  }
  return {
    state: { selected, edges: EMPTY_EDGES, gesture: dragAt(spot, selected) },
    graph,
    commit: false,
  };
}

/** 点节点：增选键=切换成员（不起拖）；普通=未选中先独选、已选中保留整集——均起拖动。
 * 只读（票 14）：选中语义照旧，手势落 idle（不写图）。
 * Alt（票 03）：已选中节点=复制起手（克隆整选区并拖副本，原节点不动）。 */
function downOnNode(
  state: SelectionMachineState,
  world: SelectionWorld,
  spot: DownSpot,
  nodeId: string,
): SelectionMachineResult {
  const graph = world.graph;
  if (spot.additive) {
    const next = new Set(state.selected);
    if (next.has(nodeId)) next.delete(nodeId);
    else next.add(nodeId);
    return {
      state: { ...state, selected: next, gesture: { kind: 'idle' } },
      graph,
      commit: false,
    };
  }
  const selected = state.selected.has(nodeId) ? state.selected : new Set([nodeId]);
  if (world.readOnly)
    return {
      state: { selected, edges: EMPTY_EDGES, gesture: { kind: 'idle' } },
      graph,
      commit: false,
    };
  if (state.selected.has(nodeId)) {
    const duplicated = duplicateAtDown(world, state.selected, spot);
    if (duplicated !== undefined) return duplicated;
  }
  return {
    state: { selected, edges: EMPTY_EDGES, gesture: dragAt(spot, selected) },
    graph,
    commit: false,
  };
}

/** Alt 复制起手（票 03）：门面计划零偏移克隆整选区，拖动 id 换成副本 id；
 * 计划空/未注入=undefined（调用方回退普通拖动）。只读已在调用方短路。 */
function duplicateAtDown(
  world: SelectionWorld,
  selected: ReadonlySet<string>,
  spot: DownSpot,
): SelectionMachineResult | undefined {
  if (!spot.alt || world.duplicate === undefined) return undefined;
  const result = world.duplicate(world.graph, selected);
  if (result.newIds.size === 0) return undefined;
  return {
    state: {
      selected: result.newIds,
      edges: EMPTY_EDGES,
      gesture: dragAt(spot, result.newIds, true),
    },
    graph: result.graph,
    commit: false,
  };
}

/** 选区拖动起手（节点/组两路同形收口）；duplicate=Alt 克隆手势标记（票 03/08 契约）。 */
function dragAt(spot: DownSpot, ids: ReadonlySet<string>, duplicate = false): SelectionGesture {
  return duplicate
    ? { kind: 'drag', last: spot.point, ids, duplicate: true }
    : { kind: 'drag', last: spot.point, ids };
}

/** 点空白：普通=即清现选（单击空白=清场，节点与边双清），增选键=现选保留为并集
 * 基底（边集照旧保留——框选只改节点集）；均起框选。 */
function downOnEmpty(
  state: SelectionMachineState,
  graph: CanvasGraphState,
  spot: DownSpot,
): SelectionMachineResult {
  const base = spot.additive ? state.selected : new Set<string>();
  return {
    state: {
      selected: base,
      edges: spot.additive ? state.edges : EMPTY_EDGES,
      gesture: { kind: 'box', anchor: spot.point, current: spot.point, base },
    },
    graph,
    commit: false,
  };
}

function pointerMove(
  state: SelectionMachineState,
  world: SelectionWorld,
  event: Extract<KernelInputEvent, { type: 'pointer-move' }>,
): SelectionMachineResult {
  const { graph, viewport } = world;
  const gesture = state.gesture;
  if (gesture.kind === 'box') {
    const next = { ...gesture, current: screenToGraph(viewport, event) };
    return { state: { ...state, gesture: next }, graph, commit: false };
  }
  if (gesture.kind !== 'drag') return noOp(state, graph);
  if (world.readOnly) return noOp(state, graph); // 只读：pointer-move 永不写图
  // 拖动位移：图坐标域增量（缩放折算含于坐标变换），一次 move 一个新图（暂存不 commit）
  const p = screenToGraph(viewport, event);
  const dx = p.x - gesture.last.x;
  const dy = p.y - gesture.last.y;
  if (dx === 0 && dy === 0) return noOp(state, graph);
  return {
    state: { ...state, gesture: { ...gesture, last: p } },
    graph: moveNodes(graph, gesture.ids, dx, dy),
    commit: false,
  };
}

/** 松开不读坐标（取消路 pointercancel 视同本事件，同型安全）：拖动=手势完成 commit；
 * 框选=基底∪相交者落选（普通模式基底空=替换语义）。 */
function pointerUp(state: SelectionMachineState, world: SelectionWorld): SelectionMachineResult {
  const graph = world.graph;
  const gesture = state.gesture;
  if (gesture.kind === 'drag') {
    return { state: { ...state, gesture: { kind: 'idle' } }, graph, commit: true };
  }
  if (gesture.kind === 'box') {
    const selected = new Set(gesture.base);
    for (const node of nodesIntersectingRect(world, hittableNodes(graph), boxRect(gesture))) {
      selected.add(node.id);
    }
    return { state: { ...state, selected, gesture: { kind: 'idle' } }, graph, commit: false };
  }
  return noOp(state, graph);
}

/** Delete（票 36 起经结构面锁过滤；票 13 同删节点与边）：节点=选中集 ∖ 锁定者 ∖
 * 冻结边可编辑端，边=选中边 ∖ 冻结边；混合选区一次图改写、恰一张 commit。过滤面
 * 单源住 edge-selection（deleteSelectionObjects）；全拦/全陈旧=整单 no-op（状态图
 * 零变化零 commit——被拦路径快照根本没有，撤销面自动消解）。无锁=既有全删语义
 * 零迁移，无选边时与旧节点删除路径同图。 */
function keyDown(
  state: SelectionMachineState,
  world: SelectionWorld,
  key: string,
): SelectionMachineResult {
  const graph = world.graph;
  if (key === ESCAPE_KEY) return escapeGesture(state, graph);
  if (key !== DELETE_KEY || world.readOnly) return noOp(state, graph); // 只读：Delete 忽略
  if (state.selected.size === 0 && (state.edges?.size ?? 0) === 0) return noOp(state, graph);
  const deletion = deleteSelectionObjects(
    world.locks,
    graph,
    state.selected,
    state.edges ?? EMPTY_EDGES,
  );
  if (deletion === undefined) return noOp(state, graph);
  return {
    state: { selected: deletion.selected, edges: deletion.edges, gesture: { kind: 'idle' } },
    graph: deletion.graph,
    commit: true,
  };
}

/** Escape：终止在途手势（拖动半程位移仍 commit——快照队列 current 停在拖前，
 * 不 commit 会让下一次 undo 跳档）并清空节点与边选区（票 13 双清，含框选中止）。 */
function escapeGesture(
  state: SelectionMachineState,
  graph: CanvasGraphState,
): SelectionMachineResult {
  if (
    state.gesture.kind === 'idle' &&
    state.selected.size === 0 &&
    (state.edges?.size ?? 0) === 0
  ) {
    return noOp(state, graph);
  }
  const commit = state.gesture.kind === 'drag';
  return {
    state: { selected: new Set<string>(), edges: EMPTY_EDGES, gesture: { kind: 'idle' } },
    graph,
    commit,
  };
}
