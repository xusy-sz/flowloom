/** Canvas 位图公共指标（票 06/18 复核 P1）：devicePixelRatio 读取与像素上限单点——
 * 小地图位图与 2D 边层位图共用同一 DPR 归一与 8M 上限口径，免两份「位图尺寸/
 * 超限回退」手算漂移。纯函数零 DOM 类型（Size 取内核形），node 环境可直测。
 *
 * 两种超限姿态由消费面决定（本模块只给读数）：
 * - 小地图=按面积比**降采样**（ratio < dpr，capped=true）继续画；
 * - 2D 边层=超限即回退 SVG（看到 capped=true 就当不可用）。
 * 上限值与 spec §4.15 建议同值（8M 像素）。 */
import type { Size } from '../kernel/index';

/** 位图像素上限（CSS 面积 × DPR² 超限即 capped；spec §4.15 建议 8M）。 */
export const CANVAS_BITMAP_MAX_PIXELS = 8_000_000;

/** 位图几何读数（css=CSS 尺寸；width/height=设备像素；pixelRatio=实际落笔倍率；
 * capped=是否因上限被压低/超限）。 */
export interface CanvasBitmapMetrics {
  cssWidth: number;
  cssHeight: number;
  width: number;
  height: number;
  pixelRatio: number;
  capped: boolean;
}

/** 当前 devicePixelRatio：无 window（node/SSR）回退 1。绘制时点读取。 */
export function canvasDevicePixelRatio(): number {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio;
}

/** DPR 位图尺寸：非法 DPR 归 1；超像素上限按面积比降采样（capped=true）。
 * 调用方保证 CSS 尺寸为正有限数（零尺寸=不可绘制，各消费面先短路）。 */
export function canvasBitmapMetrics(css: Size, dpr: number = 1): CanvasBitmapMetrics {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const cssWidth = Number.isFinite(css.width) && css.width > 0 ? css.width : 1;
  const cssHeight = Number.isFinite(css.height) && css.height > 0 ? css.height : 1;
  const desired = cssWidth * cssHeight * safeDpr * safeDpr;
  const ratio =
    desired > CANVAS_BITMAP_MAX_PIXELS
      ? safeDpr * Math.sqrt(CANVAS_BITMAP_MAX_PIXELS / desired)
      : safeDpr;
  let width = Math.max(1, Math.round(cssWidth * ratio));
  let height = Math.max(1, Math.round(cssHeight * ratio));
  // 四舍五入可能让乘积略越上限：再按面积比收一次（floor 保证不反弹）。
  if (width * height > CANVAS_BITMAP_MAX_PIXELS) {
    const shrink = Math.sqrt(CANVAS_BITMAP_MAX_PIXELS / (width * height));
    width = Math.max(1, Math.floor(width * shrink));
    height = Math.max(1, Math.floor(height * shrink));
  }
  return {
    cssWidth,
    cssHeight,
    width,
    height,
    pixelRatio: ratio,
    capped: ratio < safeDpr,
  };
}
