/** 视口动作命令（票 22 自 controller 抽出守 400 行红线——keyboard-actions 先例）：
 * 全图适配的尺寸读数与 kernel 目标计算在渲染层调用方（CanvasView.fitView 量容器），
 * 本模块只做「尺寸 → fitView 视口 → setViewport」的 kernel 接线。 */
import type { CanvasController } from './controller';
import { FIT_VIEW_MARGIN, fitView as fitViewKernel } from '../kernel/index';

/** 全图适配（空图/零尺寸 no-op false）。margin 缺省=06 定稿 FIT_VIEW_MARGIN。 */
export function fitViewOf(
  controller: CanvasController,
  width: number,
  height: number,
  margin: number = FIT_VIEW_MARGIN,
): boolean {
  const next = fitViewKernel(
    { registry: controller.registry, subgraphs: controller.getState().subgraphs },
    controller.getState().nodes,
    { width, height },
    { margin, limits: controller.viewportLimits },
  );
  if (next === undefined) return false;
  controller.setViewport(next);
  return true;
}
