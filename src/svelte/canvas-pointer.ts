/** 画布根指针接线（票 15 自 CanvasView 抽出守 400 行红线——剔除接线入根组件后贴线；
 * 行为逐字搬移，既有挂载缝测试为对照面）：DOM 指针→归一化内核事件；起拖捕获语义
 * ——平移/选区/连线/reroute 手势进行中捕获指针，拖出画布仍持续收事件（jsdom 无
 * 实现，容错跳过）。 */
import type { CanvasController } from './controller';
import { elementRect, normalizePointer } from './input-normalize';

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
): CanvasPointerHandlers {
  function dispatchPointer(e: PointerEvent): void {
    controller.dispatchInput(normalizePointer(e, elementRect(root())));
  }

  /** 平移（镜头手势）/选区手势/连线手势/reroute 手势起拖即捕获：拖出画布仍持续收事件。 */
  function onPointerDown(e: PointerEvent): void {
    if (e.button === 1) e.preventDefault(); // 中键默认行为=自动滚动
    dispatchPointer(e);
    if (gestureActive(controller)) {
      try {
        root()?.setPointerCapture(e.pointerId);
      } catch {
        /* 指针已失效或环境无指针捕获（jsdom） */
      }
    }
  }

  /** 指针取消（系统手势接管等）= 交互终止：视同 pointer-up（机内不读坐标）。 */
  function onPointerCancel(): void {
    controller.dispatchInput({ type: 'pointer-up', x: 0, y: 0, modifiers: [] });
  }

  return {
    onPointerDown,
    onPointerMove: dispatchPointer,
    onPointerUp: dispatchPointer,
    onPointerCancel,
  };
}

function gestureActive(controller: CanvasController): boolean {
  return (
    controller.getViewportMachineState().panning ||
    controller.getSelectionState().gesture.kind !== 'idle' ||
    controller.getLinkState().gesture.kind !== 'idle' ||
    controller.getRerouteState().gesture.kind !== 'idle'
  );
}
