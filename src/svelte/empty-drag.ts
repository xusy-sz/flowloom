/** 空画布左键拖动路由（票 04，spec §5.2）：缺省 plain 拖=平移（3px 死区；≤3px
 * 松开=点空白清选区）；boxModifier（缺省 Ctrl，可配 meta/alt）+拖=替换框选；
 * Shift+拖=追加框选；`emptyDrag:'box'` 整档直通、逐字回到 1.33.0。
 * 命中判定经 controller.getContextHitAt（与右键菜单同源复合命中，喂完整世界）；
 * 平移复用视口机中键路——越过死区时以按下点合成 button=1 的 pointer-down，随后
 * 真 move 到达（首帧位移=整段拖动，画布跟手），其余三机由 panOccupied 让位。
 * 点击清选区以按下点合成 down/up 一对喂选区机（既有「点空白清场」语义）。
 * 双击兼容：两次 ≤3px 点击不产生平移，native dblclick 照常开搜索。 */

import type { KernelInputEvent, ModifierKey } from '../kernel/index';
import type { CanvasController } from './controller';

/** 起拖死区（屏幕 px）：总位移 ≤3px 视为点击（spec §5.2 点击清选区判定）。 */
export const EMPTY_DRAG_DEAD_ZONE_PX = 3;

/** DOM button 语义：0=左键（本路由唯一入口）、1=中键（平移机既有起手键）。 */
const LEFT_BUTTON = 0;
const MIDDLE_BUTTON = 1;

/** 非 boxModifier 的修饰键：按下即按既有选区语义直通（Ctrl/Alt/Meta 全列）。 */
const NON_PAN_MODIFIERS: readonly ModifierKey[] = ['ctrl', 'alt', 'meta'];

type PointerDownEvent = Extract<KernelInputEvent, { type: 'pointer-down' }>;
type PointerMoveEvent = Extract<KernelInputEvent, { type: 'pointer-move' }>;
type PointerUpEvent = Extract<KernelInputEvent, { type: 'pointer-up' }>;

/** 左键按下路由结果：pass=调用方走既有全路；dispatched=路由已派发（调用方只补
 * 手势捕获）；candidate=平移候选（调用方不派发不捕获——路由已捕获）。 */
export type DownRoute = 'pass' | 'dispatched' | 'candidate';

/** 平移候选：指针 id+按下点（屏幕域）+是否已越过死区（已合成中键 down）。 */
interface PanCandidate {
  pointerId: number | undefined;
  startX: number;
  startY: number;
  started: boolean;
}

/** 路由实例态：候选是本路由私有的在途手势（不进内核机态）。 */
interface RouterState {
  controller: CanvasController;
  root: () => HTMLElement | undefined;
  candidate: PanCandidate | undefined;
}

export interface EmptyDragRouter {
  routeDown(event: PointerDownEvent, pointerId: number | undefined): DownRoute;
  /** true=事件归本路由（已吞或已转发），调用方不得再派发。 */
  routeMove(event: PointerMoveEvent, pointerId: number | undefined): boolean;
  /** true=事件归本路由（已转发/已合成点击对），调用方不得再派发。 */
  routeUp(event: PointerUpEvent, pointerId: number | undefined, button: number): boolean;
  /** true=在途候选已收场，调用方不得再派发（已起平移时路由喂现有取消路）。 */
  routeCancel(): boolean;
}

export function createEmptyDragRouter(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
): EmptyDragRouter {
  const state: RouterState = { controller, root, candidate: undefined };
  return {
    routeDown: (event, pointerId) => routeDown(state, event, pointerId),
    routeMove: (event, pointerId) => routeMove(state, event, pointerId),
    routeUp: (event, pointerId, button) => routeUp(state, event, pointerId, button),
    routeCancel: () => routeCancel(state),
  };
}

function routeDown(
  state: RouterState,
  event: PointerDownEvent,
  pointerId: number | undefined,
): DownRoute {
  const controller = state.controller;
  if (event.button !== LEFT_BUTTON) return 'pass';
  if (controller.getViewportMachineState().spaceDown || gestureActive(controller)) return 'pass';
  const config = controller.getInputPointer();
  if (config.emptyDrag === 'box') return 'pass';
  if (controller.getContextHitAt(event.x, event.y).kind !== 'empty') return 'pass';
  if (event.modifiers.includes(config.boxModifier)) {
    return boxReplace(state, event, config.boxModifier);
  }
  if (!isPanModifierSet(event.modifiers)) return 'pass';
  state.candidate = { pointerId, startX: event.x, startY: event.y, started: false };
  capture(state.root, pointerId);
  return 'candidate';
}

/** boxModifier+空白=替换框选：剥掉该修饰键后派发（选区机见空基底起框；Shift 等
 * 其余修饰保留——Ctrl+Shift 仍是追加）。 */
function boxReplace(
  state: RouterState,
  event: PointerDownEvent,
  boxModifier: ModifierKey,
): DownRoute {
  state.controller.dispatchInput({
    ...event,
    modifiers: event.modifiers.filter((mod) => mod !== boxModifier),
  });
  return 'dispatched';
}

function routeMove(
  state: RouterState,
  event: PointerMoveEvent,
  pointerId: number | undefined,
): boolean {
  const candidate = state.candidate;
  if (candidate === undefined || candidate.pointerId !== pointerId) return false;
  if (!candidate.started) {
    if (distanceFrom(candidate, event) <= EMPTY_DRAG_DEAD_ZONE_PX) return true;
    candidate.started = true;
    startPan(state.controller, candidate);
  }
  state.controller.dispatchInput(event);
  return true;
}

function routeUp(
  state: RouterState,
  event: PointerUpEvent,
  pointerId: number | undefined,
  button: number,
): boolean {
  const candidate = state.candidate;
  if (candidate === undefined || candidate.pointerId !== pointerId) return false;
  if (button !== LEFT_BUTTON) return false;
  state.candidate = undefined;
  release(state.root, pointerId);
  if (candidate.started) {
    state.controller.dispatchInput(event); // 真松开结束平移（选区/连线/reroute 由守卫让位）
    return true;
  }
  if (distanceFrom(candidate, event) > EMPTY_DRAG_DEAD_ZONE_PX) {
    // 浏览器未投递 move 的大位移（罕见）：按平移收场，不误判点击清选区
    startPan(state.controller, candidate);
    state.controller.dispatchInput(event);
    return true;
  }
  clickOnEmpty(state.controller, candidate);
  return true;
}

function routeCancel(state: RouterState): boolean {
  const candidate = state.candidate;
  if (candidate === undefined) return false;
  state.candidate = undefined;
  release(state.root, candidate.pointerId);
  // 已起平移：喂既有取消路（pointer-up）结束平移态；未起=候选静默丢弃
  if (candidate.started) {
    state.controller.dispatchInput({ type: 'pointer-up', x: 0, y: 0, modifiers: [] });
  }
  return true;
}

/** 三机手势在途判定（空画布路由让位前置）：平移/选区/连线/reroute 任一 non-idle。 */
export function gestureActive(controller: CanvasController): boolean {
  return (
    controller.getViewportMachineState().panning ||
    controller.getSelectionState().gesture.kind !== 'idle' ||
    controller.getLinkState().gesture.kind !== 'idle' ||
    controller.getRerouteState().gesture.kind !== 'idle'
  );
}

/** 无 Shift 且无 Ctrl/Alt/Meta 才是平移候选（有其他修饰=既有选区语义直通）。 */
function isPanModifierSet(modifiers: readonly ModifierKey[]): boolean {
  return !modifiers.includes('shift') && !NON_PAN_MODIFIERS.some((mod) => modifiers.includes(mod));
}

/** 合成平移起手（视口机中键路）：按下点+button=1，三机在 panOccupied 下让位。 */
function startPan(controller: CanvasController, start: PanCandidate): void {
  controller.dispatchInput({
    type: 'pointer-down',
    x: start.startX,
    y: start.startY,
    button: MIDDLE_BUTTON,
    modifiers: [],
  });
}

/** 点空白清选区：以**按下点**（命中空白处）合成 down/up 一对喂选区机——机内既有
 * 「点空白清场」语义、零快照。用按下点而非松开点：≤3px 抖动跨到节点边缘也仍按
 * 空白点击清场。 */
function clickOnEmpty(controller: CanvasController, start: PanCandidate): void {
  const at = { x: start.startX, y: start.startY };
  controller.dispatchInput({ type: 'pointer-down', ...at, button: LEFT_BUTTON, modifiers: [] });
  controller.dispatchInput({ type: 'pointer-up', ...at, modifiers: [] });
}

function distanceFrom(start: PanCandidate, at: { x: number; y: number }): number {
  return Math.hypot(at.x - start.startX, at.y - start.startY);
}

/** 指针捕获容错（jsdom 无实现、指针已失效）：拖出画布仍持续收事件。 */
function capture(root: () => HTMLElement | undefined, pointerId: number | undefined): void {
  try {
    if (pointerId !== undefined) root()?.setPointerCapture(pointerId);
  } catch {
    /* 环境无指针捕获 */
  }
}

function release(root: () => HTMLElement | undefined, pointerId: number | undefined): void {
  try {
    const el = root();
    if (pointerId !== undefined && el?.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    /* 同上 */
  }
}
