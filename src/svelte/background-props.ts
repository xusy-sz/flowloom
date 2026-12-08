/** 背景 props 与自适应格距纯函数（票 02，spec §4.10）：背景是纯呈现旁挂面——
 * 宿主只给 `variant`/`gap`/`size`，间距随视口按 2 的幂步进；本模块零 DOM/Svelte
 * 依赖，步进数学与样式串在 Node 里直测，组件只消费结果。背景不进图数据/undo/
 * 序列化/semanticHash，导出（PNG/SVG）走独立生成器，天然保持中性底。 */
import type { CanvasViewport } from '../kernel/index';

/** 屏幕间距缺省值（px，spec §4.10）。 */
export const DEFAULT_BACKGROUND_GAP = 24;

/** 背景三态（spec §4.10）：点阵/网格/十字。 */
export type BackgroundVariant = 'dots' | 'grid' | 'cross';

/** `CanvasView.background` 形状（票 02）：undefined=不渲染（1.34.0 DOM 不变）。 */
export interface BackgroundOptions {
  /** 背景形态：点阵/网格/十字。 */
  variant: BackgroundVariant;
  /** 屏幕间距目标值（px），缺省 24；实际屏幕间距经 2 的幂步进落在 [gap, 2×gap)。 */
  gap?: number;
  /** 点直径/线宽/十字臂粗（屏幕 px）：dots 缺省 2、grid 缺省 1、cross 缺省 2。 */
  size?: number;
}

/** 每种形态的 `size` 缺省（屏幕 px）——点=直径、线=线宽、十字=臂粗。 */
const DEFAULT_SIZES: Record<BackgroundVariant, number> = { dots: 2, grid: 1, cross: 2 };

/** 形态配色 token（tokens.css 已有座位；组件内保留浅色 fallback）。 */
const BG_COLORS: Record<BackgroundVariant, string> = {
  dots: 'var(--fl-bg-dot, #cbd5e1)',
  grid: 'var(--fl-bg-line, #e2e8f0)',
  cross: 'var(--fl-bg-cross, #94a3b8)',
};

/** 自适应格距读数：世界格距按 `step` 倍率步进，屏幕格距恒落在 [gap, 2×gap)。 */
export interface BackgroundGridMetrics {
  /** 2 的幂步进倍率（世界格距 = gap × step）。 */
  step: number;
  /** 世界坐标格距（CSS px 世界单位）。 */
  worldGap: number;
  /** 屏幕格距 = worldGap × scale。 */
  screenGap: number;
}

/** 视口倍率的防御夹取：视口限位远窄于该范围，仅防病态输入拖死步进循环。 */
const MIN_GRID_SCALE = 1e-6;
const MAX_GRID_SCALE = 1e6;

function positiveOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** 自适应格距（票 02）：世界格距从 gap 出发按 2 的幂加粗/细分，使屏幕格距回到
 * [gap, 2×gap)——缩小时世界格距加倍（不糊成实心），放大时减半（不稀成孤点）。
 * 返回屏幕格距与世界格距同源，组件据此定 `background-size` 与平移相位。 */
export function backgroundGridMetrics(
  scale: number,
  gap: number = DEFAULT_BACKGROUND_GAP,
): BackgroundGridMetrics {
  const safeGap = positiveOr(gap, DEFAULT_BACKGROUND_GAP);
  const safeScale =
    Number.isFinite(scale) && scale > 0
      ? Math.min(MAX_GRID_SCALE, Math.max(MIN_GRID_SCALE, scale))
      : 1;
  let step = 1;
  while (safeGap * safeScale * step < safeGap) step *= 2;
  while (safeGap * safeScale * step >= safeGap * 2) step /= 2;
  return { step, worldGap: safeGap * step, screenGap: safeGap * safeScale * step };
}

/** 背景层渲染读数：variant 供 `data-fl-background` 钩子，style 为完整内联样式串。 */
export interface BackgroundLayer {
  variant: BackgroundVariant;
  style: string;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function scaleOf(viewport: CanvasViewport): number {
  return viewport.scale > 0 && Number.isFinite(viewport.scale) ? viewport.scale : 1;
}

function variantOf(background: BackgroundOptions): BackgroundVariant {
  return background.variant === 'grid' || background.variant === 'cross'
    ? background.variant
    : 'dots';
}

function sizeOf(background: BackgroundOptions): number {
  return positiveOr(background.size, DEFAULT_SIZES[variantOf(background)]);
}

function round(value: number, digits = 3): string {
  return Number(value.toFixed(digits)).toString();
}

/** 正模：把平移相位折回 [0, period)——CSS 背景图相位只认正值。 */
function wrap(value: number, period: number): number {
  const remainder = value % period;
  return remainder < 0 ? remainder + period : remainder;
}

/** 逐形态渐变串：颜色只引用 token（宿主 CSS 覆盖即可），尺寸均为屏幕 px。
 * 点/十字画在瓦片中心——四分之一圆/臂若画在角上，背景瓦片各自裁切后不会跨瓦片
 * 拼回整图（相邻瓦片的图案锚在各自左上角），会退化成小角块。 */
function imageOf(variant: BackgroundVariant, size: number): string {
  const color = BG_COLORS[variant];
  if (variant === 'dots') {
    const radius = round(size / 2);
    return `radial-gradient(circle at 50% 50%, ${color} 0 ${radius}px, transparent ${radius}px)`;
  }
  if (variant === 'grid') {
    const width = round(size);
    return (
      `linear-gradient(to right, ${color} 0 ${width}px, transparent ${width}px), ` +
      `linear-gradient(to bottom, ${color} 0 ${width}px, transparent ${width}px)`
    );
  }
  const arm = round(size * 3);
  const half = round(size / 2);
  return (
    `radial-gradient(ellipse ${arm}px ${half}px at 50% 50%, ${color} 0 100%, transparent 100%), ` +
    `radial-gradient(ellipse ${half}px ${arm}px at 50% 50%, ${color} 0 100%, transparent 100%)`
  );
}

/** 背景层样式（票 02）：元素挂在 `.fl-world` 首子，自身用 1/scale 反缩放铺满视口，
 * 因而背景渐变在屏幕坐标里重复——`background-size` 直接是自适应屏幕格距；平移相位
 * 取世界位移的屏幕量取模，图案随内容平移；pointer-events: none 交给画布手势。 */
export function backgroundLayerOf(
  background: BackgroundOptions,
  viewport: CanvasViewport,
): BackgroundLayer {
  const variant = variantOf(background);
  const gap = positiveOr(background.gap, DEFAULT_BACKGROUND_GAP);
  const scale = scaleOf(viewport);
  const offsetX = finiteOr(viewport.offsetX, 0);
  const offsetY = finiteOr(viewport.offsetY, 0);
  const metrics = backgroundGridMetrics(scale, gap);
  const screenGap = round(metrics.screenGap);
  const style = [
    'position: absolute',
    'pointer-events: none',
    `left: ${round(offsetX)}px`,
    `top: ${round(offsetY)}px`,
    'width: 100%',
    'height: 100%',
    'transform-origin: 0 0',
    `transform: scale(${round(1 / scale, 6)})`,
    'background-repeat: repeat',
    `background-image: ${imageOf(variant, sizeOf(background))}`,
    `background-size: ${screenGap}px ${screenGap}px`,
    `background-position: ${round(wrap(-offsetX * scale, metrics.screenGap))}px` +
      ` ${round(wrap(-offsetY * scale, metrics.screenGap))}px`,
  ].join('; ');
  return { variant, style };
}
