/** 选区交互机（票 04）：空白框选多选、Ctrl/Shift 点选增减、选中集整体拖动、
 * 点未选中节点先独选再单拖、Delete 删除选中集、Escape 清空选区。
 * 纯 reducer over 抽象输入事件（引擎无关红线；视口机 interaction.ts 的姊妹机——
 * 交互机族住 kernel，DOM 事件归一化仍只在渲染层一处）。
 * 票 08 增拖动吸附：world.snap 注入渲染层剔除后的候选场，拖动帧在写图前把
 * computeSnap 的 dx/dy 并入位移；gesture.correction 记住本帧已并入的修正量，
 * 离开阈值/Alt 关闭/手势结束时释放（节点回到原始拖距，不累积吸附偏移）。
 *
 * 手势级快照粒度策略（本票立策，后续一切拖拽类交互照此）：拖动中每次 pointer-move
 * 产出图效果但 commit=false（门面暂存渲染、不入快照队列）；手势完成事件 commit=true
 * ——一次完整拖动（按下到松开）恰入一张 undo 快照。
 *
 * no-op 同引用契约：事件不产生任何变化时返回原 state/graph 引用（订阅去抖依据）。 */
import type {
  CanvasGraphState,
  CanvasGroup,
  CanvasNode,
  CanvasSubgraph,
  CanvasViewport,
  KernelInputEvent,
} from './types';
import type { NodeRegistry } from './registry';
import type { DuplicateResult } from './duplicate';
import { deletableIds, type NodeLocks } from './locks';
import { hitTestGroup, hitTestNode, hitTestPort, nodesIntersectingRect } from './hittest';
import { removeNodes } from './graph';
import { hittableNodes } from './group-collapse';
import { screenToGraph, type Point } from './viewport';
import type { Rect } from './geometry';
import type { SnapArena, SnapGuide } from './snap';
import { dragMove, type DragStep } from './selection-drag';

/** DOM button 语义：0=左键（选区手势专用键）。 */
const LEFT_BUTTON = 0;
const ESCAPE_KEY = 'Escape';
const DELETE_KEY = 'Delete';

/** 活动手势：框选（两点图坐标+增选并集基底）或选区拖动（最近图坐标+拖动 id 集）。
 * drag.duplicate=true=Alt 按下时已克隆起手（票 03）：拖动的是副本、原节点留在原地；
 * 拖动中松开 Alt 不取消克隆。与票 08 吸附的优先级：pointer-down 的 Alt 归复制，
 * pointer-move 的 Alt 仍归「临时关吸附」——复制手势在 Alt 按住期不吸附，松开后
 * 副本恢复可吸附；两义按事件相位分层，不抢同一判定位。 */
export type SelectionGesture =
  | { kind: 'idle' }
  | { kind: 'box'; anchor: Point; current: Point; base: ReadonlySet<string> }
  | {
      kind: 'drag';
      last: Point;
      ids: ReadonlySet<string>;
      duplicate?: true;
      /** 已并入当前帧的吸附修正量（票 08）：下一帧先从位移里扣除再重算，
       * 离开阈值/Alt 关闭即归零释放——不产生累积偏移。 */
      correction?: Point;
    };

/** 选区机状态：选中节点 id 集（M1 平面集；三层 scope 形留 M2 子图位）+在途手势。 */
export interface SelectionMachineState {
  selected: ReadonlySet<string>;
  gesture: SelectionGesture;
}

/** 初始态：空选区、无在途手势。 */
export function initialSelectionMachineState(): SelectionMachineState {
  return { selected: new Set(), gesture: { kind: 'idle' } };
}

/** reducer 结果：新状态 + 本事件图效果（无效果时与传入同引用）+ 手势完成信号
 * （拖动松开/Delete/Escape 中止拖动）——门面按 commit 分流：true 恰 commit 一张快照。 */
export interface SelectionMachineResult {
  state: SelectionMachineState;
  graph: CanvasGraphState;
  commit: boolean;
  /** 拖动帧吸附参考线（票 08）：仅 pointer-move 拖动帧给出（无吸附=空数组，显式
   * 清旧线）；手势结束帧给空数组；其余事件 undefined=不动渲染层当前值。 */
  guides?: readonly SnapGuide[];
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
  /** Alt 拖拽复制计划（票 03：门面注入零偏移克隆闭包——kernel 仍纯，分配器在门面）。
   * 缺省=不识别 Alt 复制（既有拖动语义零变化）。 */
  duplicate?: (graph: CanvasGraphState, selected: ReadonlySet<string>) => DuplicateResult;
  /** 吸附候选场（票 08）：渲染层按视口剔除并排除移动节点后注入；缺省=不吸附
   * （既有拖动语义零变化）。pointer-move 帧含 Alt=临时关闭（复制手势同相位）。 */
  snap?: SnapArena;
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

/** 图回退/重做后的选区修剪：剔除已不存在的 id 并终止在途手势（选区恒 ⊆ 图节点集）。 */
export function pruneSelection(
  state: SelectionMachineState,
  graph: CanvasGraphState,
): SelectionMachineState {
  const alive = [...state.selected].filter((id) => graph.nodes.some((n) => n.id === id));
  const selected = alive.length === state.selected.size ? state.selected : new Set<string>(alive);
  if (selected === state.selected && state.gesture.kind === 'idle') return state;
  return { selected, gesture: { kind: 'idle' } };
}

/** 选区 id 集→节点对象投影（票 44 宿主便捷面单源）：图序保形（与点选次序无关）、
 * 节点对象同引用（图不可变值语义——未变节点恒同对象，store 面去抖依据）；空集
 * 空数组。controller.getSelectedNodes 与 selection store 两消费方同实现。 */
export function selectedNodes(
  graph: CanvasGraphState,
  selected: ReadonlySet<string>,
): CanvasNode[] {
  return graph.nodes.filter((node) => selected.has(node.id));
}

/** 图序末位选中锚点（票 50 遍历/aria-activedescendant/Enter 激活面的单源锚）：
 * 选中集在 graph.nodes 序中的最后一个（与点选次序无关）；空选区/空图 undefined。
 * 多选「只指一个」的已知边界以此锚定（票 47 裁 2）。泛型签名：消费面既喂
 * CanvasNode[]（命令/激活）也喂结构面 {id}[]（labels 引用面）。 */
export function selectionAnchor<T extends { id: string }>(
  nodes: readonly T[],
  selected: ReadonlySet<string>,
): T | undefined {
  let anchor: T | undefined;
  for (const node of nodes) if (selected.has(node.id)) anchor = node;
  return anchor;
}

/** 键盘遍历改选区（票 50，Tab/Shift+Tab 命令执行体的 kernel 纯函数）：无选区=
 * 图序首（step=1）/末（step=-1）；有选区=自锚点（图序末位选中）步进一位替换单选
 * ——多选收窄为步进落点（锚点语义见 selectionAnchor），图序循环 wrap（末位后回
 * 首位）。空图 undefined（命令 no-op）；图序=graph.nodes 序（确定稳定，票 47 裁 2）。 */
export function traverseSelection(
  nodes: readonly CanvasNode[],
  selected: ReadonlySet<string>,
  step: 1 | -1,
): ReadonlySet<string> | undefined {
  if (nodes.length === 0) return undefined;
  const anchor = selectionAnchor(nodes, selected);
  if (anchor === undefined) return new Set([nodes[step === 1 ? 0 : nodes.length - 1]!.id]);
  const index = (nodes.indexOf(anchor) + step + nodes.length) % nodes.length;
  return new Set([nodes[index]!.id]);
}

/** 两点→规范矩形（左上角+正宽高）；与渲染共用同一几何源（单一几何源先例同 nodeSize）。 */
export function boxRect(gesture: Extract<SelectionGesture, { kind: 'box' }>): Rect {
  return {
    x: Math.min(gesture.anchor.x, gesture.current.x),
    y: Math.min(gesture.anchor.y, gesture.current.y),
    width: Math.abs(gesture.anchor.x - gesture.current.x),
    height: Math.abs(gesture.anchor.y - gesture.current.y),
  };
}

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
  // 只读（票 14）：端口点外半圈在节点矩形外——按压仍落该节点（连线机不起手势后
  // 端口按压的选区语义=照常选中节点，不当空白清选区）
  const port = world.readOnly
    ? hitTestPort(
        viewport,
        { registry: world.registry, nodes: hittableNodes(graph), subgraphs: world.subgraphs },
        event,
      )
    : undefined;
  if (port !== undefined) return downOnNode(state, world, spot, port.nodeId);
  const group = hitTestGroup(viewport, graph.groups, event);
  if (group !== undefined) return downOnGroup(state, world, spot, group);
  return downOnEmpty(state, graph, spot);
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
    return { state: { selected: next, gesture: { kind: 'idle' } }, graph, commit: false };
  }
  const selected = new Set(group.memberIds);
  if (world.readOnly)
    return { state: { selected, gesture: { kind: 'idle' } }, graph, commit: false };
  if (group.memberIds.every((id) => state.selected.has(id))) {
    const duplicated = duplicateAtDown(world, state.selected, spot);
    if (duplicated !== undefined) return duplicated;
  }
  return { state: { selected, gesture: dragAt(spot, selected) }, graph, commit: false };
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
    return { state: { selected: next, gesture: { kind: 'idle' } }, graph, commit: false };
  }
  const selected = state.selected.has(nodeId) ? state.selected : new Set([nodeId]);
  if (world.readOnly)
    return { state: { selected, gesture: { kind: 'idle' } }, graph, commit: false };
  if (state.selected.has(nodeId)) {
    const duplicated = duplicateAtDown(world, state.selected, spot);
    if (duplicated !== undefined) return duplicated;
  }
  return { state: { selected, gesture: dragAt(spot, selected) }, graph, commit: false };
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
    state: { selected: result.newIds, gesture: dragAt(spot, result.newIds, true) },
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

/** 点空白：普通=即清现选（单击空白=清场），增选键=现选保留为并集基底；均起框选。 */
function downOnEmpty(
  state: SelectionMachineState,
  graph: CanvasGraphState,
  spot: DownSpot,
): SelectionMachineResult {
  const base = spot.additive ? state.selected : new Set<string>();
  return {
    state: {
      selected: base,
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
  const step: DragStep = { point: p, dx, dy, alt: event.modifiers.includes('alt') };
  return dragMove(state, world, gesture, step);
}

/** 松开不读坐标（取消路 pointercancel 视同本事件，同型安全）：拖动=手势完成 commit；
 * 框选=基底∪相交者落选（普通模式基底空=替换语义）。 */
function pointerUp(state: SelectionMachineState, world: SelectionWorld): SelectionMachineResult {
  const graph = world.graph;
  const gesture = state.gesture;
  if (gesture.kind === 'drag') {
    return { state: { ...state, gesture: { kind: 'idle' } }, graph, commit: true, guides: [] };
  }
  if (gesture.kind === 'box') {
    const selected = new Set(gesture.base);
    for (const node of nodesIntersectingRect(world, hittableNodes(graph), boxRect(gesture))) {
      selected.add(node.id);
    }
    return { state: { selected, gesture: { kind: 'idle' } }, graph, commit: false };
  }
  return noOp(state, graph);
}

/** Delete（票 36 起经结构面锁过滤）：可删者=选中集 ∖ 锁定者 ∖ 冻结边可编辑端
 * （整条冻结含改可编辑端——删端点=改边）。混合选区=过滤删除、存活者保选；
 * 全拦=整单 no-op（状态图零变化零 commit——被拦路径快照根本没有，撤销面自动
 * 消解）。无锁=既有全删语义零迁移。 */
function keyDown(
  state: SelectionMachineState,
  world: SelectionWorld,
  key: string,
): SelectionMachineResult {
  const graph = world.graph;
  if (key === ESCAPE_KEY) return escapeGesture(state, graph);
  if (key === DELETE_KEY && world.readOnly) return noOp(state, graph); // 只读：Delete 忽略
  if (key === DELETE_KEY && state.selected.size > 0) {
    const doomed = deletableIds(world.locks, graph, state.selected);
    if (doomed.size === 0) return noOp(state, graph);
    const selected = new Set(state.selected);
    for (const id of doomed) selected.delete(id);
    return {
      state: { selected, gesture: { kind: 'idle' } },
      graph: removeNodes(graph, doomed),
      commit: true,
    };
  }
  return noOp(state, graph);
}

/** Escape：终止在途手势（拖动半程位移仍 commit——快照队列 current 停在拖前，
 * 不 commit 会让下一次 undo 跳档）并清空选区（票面语义，含框选中止）。 */
function escapeGesture(
  state: SelectionMachineState,
  graph: CanvasGraphState,
): SelectionMachineResult {
  if (state.gesture.kind === 'idle' && state.selected.size === 0) {
    return noOp(state, graph);
  }
  const commit = state.gesture.kind === 'drag';
  return {
    state: { selected: new Set<string>(), gesture: { kind: 'idle' } },
    graph,
    commit,
    guides: [],
  };
}
