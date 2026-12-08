/** 画布根指针接线（票 15 自 CanvasView 抽出守 400 行红线——剔除接线入根组件后贴线；
 * 行为逐字搬移，既有挂载缝测试为对照面）：DOM 指针→归一化内核事件；起拖捕获语义
 * ——平移/选区/连线/reroute 手势进行中捕获指针，拖出画布仍持续收事件（jsdom 无
 * 实现，容错跳过）。票 04 增空画布左键路由前置档（empty-drag.ts）：缺省 plain 拖=
 * 平移/点空白清选区、boxModifier 替换框选、Shift 追加、box 档直通——路由结果决定
 * 本层是否照旧派发与捕获。指针配置经第三参 getter 注入（复核 C：与画布根数据钩
 * 同源，路由不另读 controller 槽）。 */
import type { CanvasController } from './controller';
import type { KernelInputEvent } from '../kernel/index';
import type { ResolvedInputPointer } from './input-props';
import { pointerGestureActive } from './canvas-gesture';
import { createEmptyDragRouter } from './empty-drag';
import { elementRect, normalizePointer } from './input-normalize';
import { capturePointer } from './pointer-capture';

type PointerDownEvent = Extract<KernelInputEvent, { type: 'pointer-down' }>;
type PointerMoveEvent = Extract<KernelInputEvent, { type: 'pointer-move' }>;
type PointerUpEvent = Extract<KernelInputEvent, { type: 'pointer-up' }>;

/** 画布根四路指针处理器（模板直挂；pointercancel 视同 pointer-up 防平移态卡死）。 */
export interface CanvasPointerHandlers {
  onPointerDown(e: PointerEvent): void;
  onPointerMove(e: PointerEvent): void;
  onPointerUp(e: PointerEvent): void;
  onPointerCancel(): void;
}

export function createCanvasPointer(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
  pointer: () => ResolvedInputPointer,
  onMove?: (event: PointerMoveEvent) => void,
): CanvasPointerHandlers {
  const emptyDrag = createEmptyDragRouter(controller, root, pointer);

  /** 平移（镜头手势）/选区手势/连线手势/reroute 手势起拖即捕获：拖出画布仍持续收事件。 */
  function onPointerDown(e: PointerEvent): void {
    if (e.button === 1) e.preventDefault(); // 中键默认行为=自动滚动
    const event = normalizePointer(e, elementRect(root())) as PointerDownEvent;
    const route = emptyDrag.routeDown(event, e.pointerId);
    if (route === 'candidate') return; // 平移候选：路由已吞按下并自行捕获
    if (route === 'pass') controller.dispatchInput(event); // dispatched=路由已派发
    if (pointerGestureActive(controller)) capturePointer(root(), e.pointerId);
  }

  /** 指针取消（系统手势接管等）= 交互终止：候选静默丢弃；已起平移视同 pointer-up
   * （机内不读坐标）。 */
  function onPointerCancel(): void {
    if (emptyDrag.routeCancel()) return;
    controller.dispatchInput({ type: 'pointer-up', x: 0, y: 0, modifiers: [] });
  }

  function onPointerMove(e: PointerEvent): void {
    const event = normalizePointer(e, elementRect(root())) as PointerMoveEvent;
    if (!emptyDrag.routeMove(event, e.pointerId)) controller.dispatchInput(event);
    onMove?.(event); // 悬停等呈现旁挂单点（票 13——派发后读当下机态）
  }

  function onPointerUp(e: PointerEvent): void {
    const event = normalizePointer(e, elementRect(root())) as PointerUpEvent;
    if (!emptyDrag.routeUp(event, e.pointerId, e.button)) controller.dispatchInput(event);
  }

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
