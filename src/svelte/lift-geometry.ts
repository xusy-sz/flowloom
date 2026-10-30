/** 抬升卡片几何（票 22，21 §3/§4）：装框、节点屏幕矩形与三种 shape 的起点描述
 * ——纯函数（graphToScreen + nodeSize + viewSize），**不读 DOM 矩形**。零 Svelte /
 * 零 DOM（驱动与视图共用同一几何源；测试 A 面直测）。
 *
 * 装框公式（21 §3 逐式）：
 * ```
 * availW = min(maxSize.width,  viewW − 2×margin)
 * availH = min(maxSize.height, viewH − 2×margin)
 * contentH = min(availH − LIFT_HEADER_HEIGHT, availW / aspect)
 * contentW = contentH × aspect；cardW = contentW；cardH = contentH + LIFT_HEADER_HEIGHT
 * ```
 * 内容比例 = content 档内容区（nodeSize 去标题条）宽高比；退化（高 0/宽 0）回落
 * 1:1 防 Infinity。负可用区 clamp 0：极小视口只保标题条、内容压 0，不抛。 */
import type { CanvasNode, CanvasViewport, DefSource, LiftShape, Rect, Size } from '../kernel/index';
import { NODE_HEADER_HEIGHT, graphToScreen, nodeSize } from '../kernel/index';
import type { ResolvedLiftOptions } from './lift-props';

/** 卡片标题条高（屏幕 px，含在 `maxSize.height` 内）。 */
export const LIFT_HEADER_HEIGHT = 32;

/** 装框结果：卡片矩形（画布本地屏幕坐标，视口居中）与内容区尺寸。 */
export interface LiftGeometry {
  card: Rect;
  content: Size;
}

/** 内容区宽高比（content 档内容区；任一维 ≤0 回落 1:1——坏几何不产生 NaN）。 */
export function contentAspect(content: Size): number {
  if (content.width <= 0 || content.height <= 0) return 1;
  return content.width / content.height;
}

/** 卡片装框（纯算术）：上限框与视口夹取后按内容比例装卡，视口居中。 */
export function liftCardGeometry(
  content: Size,
  viewSize: Size,
  options: ResolvedLiftOptions,
): LiftGeometry {
  const aspect = contentAspect(content);
  const availW = Math.max(0, Math.min(options.maxSize.width, viewSize.width - options.margin * 2));
  const availH = Math.max(
    0,
    Math.min(options.maxSize.height, viewSize.height - options.margin * 2),
  );
  const contentH = Math.max(0, Math.min(availH - LIFT_HEADER_HEIGHT, availW / aspect));
  const contentW = contentH * aspect;
  const cardW = roundPx(contentW);
  const cardH = roundPx(contentH + LIFT_HEADER_HEIGHT);
  return {
    card: {
      x: roundPx((viewSize.width - cardW) / 2),
      y: roundPx((viewSize.height - cardH) / 2),
      width: cardW,
      height: cardH,
    },
    content: { width: cardW, height: roundPx(contentH) },
  };
}

/** 亚像素收敛（1e-6）：比例乘除的浮点尾差不得漏进 `style.width` 字符串（560 不是
 * 560.0000000000001——几何钉子与 DOM 读数同一数）。 */
function roundPx(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** 节点整块屏幕矩形（FLIP 起点；含低配块——nodeSize 与渲染同源，不看 DOM）。 */
export function liftNodeScreenRect(
  source: DefSource,
  viewport: CanvasViewport,
  node: CanvasNode,
): Rect {
  const size = nodeSize(source, node);
  const topLeft = graphToScreen(viewport, { x: node.x, y: node.y });
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: size.width * viewport.scale,
    height: size.height * viewport.scale,
  };
}

/** 起点夹取（21 §4）：节点**完全**出视口时把中心夹进视口（宽高不变——不从屏幕外
 * 飞入）；部分可见原样。 */
export function clampLiftStart(from: Rect, viewSize: Size): Rect {
  const right = from.x + from.width;
  const bottom = from.y + from.height;
  const outside =
    right <= 0 || from.x >= viewSize.width || bottom <= 0 || from.y >= viewSize.height;
  if (!outside) return from;
  const cx = Math.min(viewSize.width, Math.max(0, from.x + from.width / 2));
  const cy = Math.min(viewSize.height, Math.max(0, from.y + from.height / 2));
  return {
    x: cx - from.width / 2,
    y: cy - from.height / 2,
    width: from.width,
    height: from.height,
  };
}

/** 起点描述（卡片 transform 起点；p=1 一律回单位变换）。 */
export interface LiftStart {
  /** 横向/纵向起始缩放（flip 非等比；grow/center 等比）。 */
  sx: number;
  sy: number;
  /** 平移起点（卡片中心/顶左到节点对应点的位移；terminal=0）。 */
  dx: number;
  dy: number;
  /** 起点不透明度（flip 1 / grow 0.35 / center 0）。 */
  opacity: number;
  /** transform-origin（flip 顶左、其余中心——21 §4 逐字）。 */
  origin: '0 0' | 'center';
}

/** grow 最小起始缩放（21 §4：clamp [0.05,1]）。 */
const GROW_MIN_SCALE = 0.05;

/** 起点描述输入（参数收口——五参红线）。 */
export interface LiftStartInput {
  shape: LiftShape;
  from: Rect;
  to: Rect;
  viewSize: Size;
  fromScale: number;
}

/** 三种 shape 的起点（21 §4；'flip' 缺省）。出视口起点先经 clampLiftStart。 */
export function liftStartDescriptor(input: LiftStartInput): LiftStart {
  const { shape, from, to, viewSize, fromScale } = input;
  const start = clampLiftStart(from, viewSize);
  if (shape === 'center') {
    return { sx: fromScale, sy: fromScale, dx: 0, dy: 0, opacity: 0, origin: 'center' };
  }
  const scale = Math.min(1, Math.max(GROW_MIN_SCALE, ratioOf(start.width, to.width)));
  if (shape === 'grow') {
    return {
      sx: scale,
      sy: scale,
      dx: start.x + start.width / 2 - (to.x + to.width / 2),
      dy: start.y + start.height / 2 - (to.y + to.height / 2),
      opacity: 0.35,
      origin: 'center',
    };
  }
  return {
    sx: ratioOf(start.width, to.width),
    sy: ratioOf(start.height, to.height),
    dx: start.x - to.x,
    dy: start.y - to.y,
    opacity: 1,
    origin: '0 0',
  };
}

/** 起点描述 → 中间帧 transform（p∈[0,1]；spring 过冲可 >1，轻微越界是手感本体）。 */
export function liftTransformOf(start: LiftStart, p: number): string {
  const dx = start.dx * (1 - p);
  const dy = start.dy * (1 - p);
  const sx = start.sx + (1 - start.sx) * p;
  const sy = start.sy + (1 - start.sy) * p;
  return `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
}

/** 除法护栏（目标 0 宽/高 → 1：极小视口不产生 Infinity scale）。 */
function ratioOf(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 1;
}

/** 中间帧不透明度（起点 opacity → 1）。 */
export function liftOpacityOf(start: LiftStart, p: number): number {
  return Math.min(1, Math.max(0, start.opacity + (1 - start.opacity) * p));
}

/** 内容区尺寸（content 档：nodeSize 去标题条；与 nodeContentSize 同式——本模块
 * 不 import 视图层，只用于卡片几何）。 */
export function liftContentSize(source: DefSource, node: CanvasNode): Size {
  const size = nodeSize(source, node);
  return { width: size.width, height: Math.max(0, size.height - NODE_HEADER_HEIGHT) };
}
