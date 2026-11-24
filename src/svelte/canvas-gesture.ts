/** 画布手势在途谓词单源（复核 H）：出口/键盘分层只关心三机（选区/连线/reroute），
 * 空白拖动路由还要让位给镜头平移——两组名字分开，不在调用点手抄三元组，也不让
 * 同名异义（原 hasActiveCanvasGesture 与 gestureActive 相差 panning 一项）隐蔽耦合。 */
import type { CanvasController } from './controller';

/** 三机手势在途（选区 box/drag、连线、reroute 任一 non-idle——不含镜头平移）。
 * 出口命令与 plain Esc 分层用：有手势时出口不抢、Esc 归既有取消路。 */
export function canvasGestureActive(controller: CanvasController): boolean {
  return (
    controller.getSelectionState().gesture.kind !== 'idle' ||
    controller.getLinkState().gesture.kind !== 'idle' ||
    controller.getRerouteState().gesture.kind !== 'idle'
  );
}

/** 指针手势占用（三机 + 镜头平移）：空白拖动路由的让位前置——平移在途时新的
 * 左键按下落既有派生路，不另起候选。 */
export function pointerGestureActive(controller: CanvasController): boolean {
  return controller.getViewportMachineState().panning || canvasGestureActive(controller);
}
