/** ZoomControl 缩放卫星的词表与预设（票 04）：缺省三档 35%/50%/100% + aria 文案
 * 覆写面——组件只做 DOM 与门面调用（setZoom/zoomBy/setZoomLocked/fitView），缩放
 * 数学全住 kernel/controller，本模块不产生第二套判定。百分比文案按四舍五入成
 * 整数（0.355→36%），活动档判定用同值容差（浮点回演如 ×1.2 后 ÷1.2 不误伤）。 */

/** aria 文案覆写面（票 04）：逐键可选，未传键走缺省中文；preset 收整数百分比。 */
export interface ZoomControlLabels {
  /** 根组 aria-label（缺省「缩放控制」）。 */
  group?: string;
  /** 适配按钮（缺省「适配全图」）。 */
  fit?: string;
  /** 放大按钮（缺省「放大」）。 */
  zoomIn?: string;
  /** 缩小按钮（缺省「缩小」）。 */
  zoomOut?: string;
  /** 锁定按钮·未锁态（缺省「锁定缩放」）。 */
  lock?: string;
  /** 锁定按钮·已锁态（缺省「解除缩放锁定」）。 */
  unlock?: string;
  /** 预设按钮（入参=整数百分比；缺省「缩放到 N%」）。 */
  preset?: (percent: number) => string;
}

/** 缺省预设档（票 04）：35%/50%/100%（由远到近自下而上）。 */
export const ZOOM_CONTROL_PRESETS: readonly number[] = [0.35, 0.5, 1];

/** 缺省 aria 词表（中文现状——覆写只换文案，不换行为）。 */
export const DEFAULT_ZOOM_CONTROL_LABELS: Readonly<Required<ZoomControlLabels>> = {
  group: '缩放控制',
  fit: '适配全图',
  zoomIn: '放大',
  zoomOut: '缩小',
  lock: '锁定缩放',
  unlock: '解除缩放锁定',
  preset: (percent) => `缩放到 ${percent}%`,
};

/** 解析合并（浅合并+缺省填充——未传键走中文现状）。 */
export function resolveZoomControlLabels(
  labels: ZoomControlLabels | undefined,
): Required<ZoomControlLabels> {
  return { ...DEFAULT_ZOOM_CONTROL_LABELS, ...labels };
}

/** 倍率→整数百分比（按钮文案与预设 aria 共用单点）。 */
export function zoomPercent(scale: number): number {
  return Math.round(scale * 100);
}

/** 预设活动档判定：同值容差吸收浮点回演误差（例如 ×1.2 后再 ÷1.2）。 */
export function sameZoom(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}
