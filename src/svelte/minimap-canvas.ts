/** minimap Canvas 位图渲染（票 06）：尺寸/上限/重画键/绘制四段纯逻辑，组件只做
 * 「读环境、拿 context、调函数」薄接线——假 context 可直测（规约 §5：Canvas 2D
 * 不可用时用 fake context 或只测模型）。位图内容=组框/连线/节点三批路径；视口矩形
 * 不进位图（DOM/SVG overlay 单走，平移缩放只动它）。
 *
 * 为什么单张位图：旧 SVG 逐节点建 DOM，5000 节点时挂载量与样式回流压垮卫星件；
 * 位图把节点/边/组塌成一次 paint，DOM 只剩 canvas+overlay+统计三层。
 * 位图上限防「大盒 × 高 DPR」把显存/内存打穿（与 2D 边层同口径 8M 像素）。 */
import type { Size } from '../kernel/index';
import type { MinimapModel } from './minimap-model';

/** 位图像素上限（票 06）：CSS 面积 × DPR² 超限时按面积比降采样——超限宁降清晰度
 * 不炸内存（8M 与 spec §4.15 边层建议同值，风格统一）。 */
export const MINIMAP_BITMAP_MAX_PIXELS = 8_000_000;

/** Canvas 绘制面最小接口（票 06）：只声明本模块用到的成员——测试假 context 结构化
 * 满足，真实 CanvasRenderingContext2D 也结构化满足；不把 DOM 类型拖进 node 测试。 */
export interface Minimap2DContext {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  rect(x: number, y: number, width: number, height: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  fill(): void;
  stroke(): void;
}

/** 位图几何读数（票 06）：width/height=设备像素（canvas.width/height），pixelRatio=
 * 实际落笔倍率（被上限压低时小于 devicePixelRatio），capped=是否触发降采样。 */
export interface MinimapBitmapMetrics {
  cssWidth: number;
  cssHeight: number;
  width: number;
  height: number;
  pixelRatio: number;
  capped: boolean;
}

/** 位图取色（票 06）：由组件从 CSS token 解析后传入——纯层不碰 getComputedStyle。 */
export interface MinimapCanvasColors {
  node: string;
  edge: string;
  group: string;
}

/** Canvas 取色回退（票 06）：与 tokens.css 浅色缺省同值；宿主可经 token 覆盖。 */
export const MINIMAP_FALLBACK_COLORS: MinimapCanvasColors = {
  node: '#cbd5e1',
  edge: '#64748b',
  group: '#e2e8f0',
};

/** 当前 DPR（票 06）：无 window（node/SSR）回退 1。绘制时点读取——底图重画才取。 */
export function minimapDevicePixelRatio(): number {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio;
}

/** CSS token 取色（票 06）：Canvas 不认 var()——从根元素 computed style 取字符串，
 * 空值回退浅色缺省（jsdom 无级联时同缺省）。 */
export function minimapCanvasColors(root: Element | undefined): MinimapCanvasColors {
  return {
    node: resolveColor(root, '--fl-minimap-node', MINIMAP_FALLBACK_COLORS.node),
    edge: resolveColor(root, '--fl-minimap-link', MINIMAP_FALLBACK_COLORS.edge),
    group: resolveColor(root, '--fl-minimap-border', MINIMAP_FALLBACK_COLORS.group),
  };
}

function resolveColor(root: Element | undefined, name: string, fallback: string): string {
  if (root === undefined || typeof getComputedStyle !== 'function') return fallback;
  const value = getComputedStyle(root).getPropertyValue(name).trim();
  return value === '' ? fallback : value;
}

/** DPR 位图尺寸（票 06）：非法 DPR 归 1；超像素上限按面积比降采样。 */
export function minimapBitmapMetrics(css: Size, dpr: number = 1): MinimapBitmapMetrics {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const cssWidth = Math.max(1, css.width);
  const cssHeight = Math.max(1, css.height);
  const desired = cssWidth * cssHeight * safeDpr * safeDpr;
  const ratio =
    desired > MINIMAP_BITMAP_MAX_PIXELS
      ? safeDpr * Math.sqrt(MINIMAP_BITMAP_MAX_PIXELS / desired)
      : safeDpr;
  let width = Math.max(1, Math.round(cssWidth * ratio));
  let height = Math.max(1, Math.round(cssHeight * ratio));
  // 四舍五入可能让乘积略越上限：再按面积比收一次（floor 保证不反弹）。
  if (width * height > MINIMAP_BITMAP_MAX_PIXELS) {
    const shrink = Math.sqrt(MINIMAP_BITMAP_MAX_PIXELS / (width * height));
    width = Math.max(1, Math.floor(width * shrink));
    height = Math.max(1, Math.floor(height * shrink));
  }
  return {
    cssWidth: css.width,
    cssHeight: css.height,
    width,
    height,
    pixelRatio: ratio,
    capped: ratio < safeDpr,
  };
}

/** 底图重画键（票 06）：几何+盒尺寸+位图尺寸的 32 位 FNV 摘要。图不变（含仅视口
 * 变化——画布模式底图投影冻结）→ 同键 → 复用位图；MOVE/RESIZE/增删/盒/DPR 变 → 换键。
 * 只摘要几何不摘要 id：同几何换 id 的位图逐像素相同，重画无意义。 */
export function minimapBaseKey(
  model: Pick<MinimapModel, 'nodes' | 'groups' | 'edges'>,
  box: Size,
  metrics: Pick<MinimapBitmapMetrics, 'width' | 'height'>,
): string {
  let hash = 2166136261;
  const add = (value: number): void => {
    hash ^= Math.round(value * 100) >>> 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  };
  add(box.width);
  add(box.height);
  add(metrics.width);
  add(metrics.height);
  add(model.nodes.length);
  add(model.groups.length);
  add(model.edges.length);
  for (const node of model.nodes) addRect(add, node);
  for (const group of model.groups) addRect(add, group);
  for (const edge of model.edges) {
    add(edge.x1);
    add(edge.y1);
    add(edge.x2);
    add(edge.y2);
  }
  const counts = `${model.nodes.length}:${model.groups.length}:${model.edges.length}`;
  return `${hash.toString(36)}:${counts}`;
}

type AddNumber = (value: number) => void;

function addRect(
  add: AddNumber,
  rect: { x: number; y: number; width: number; height: number },
): void {
  add(rect.x);
  add(rect.y);
  add(rect.width);
  add(rect.height);
}

/** 单趟绘制底图（票 06）：清底→按 pixelRatio 缩放→组框描边/连线/节点填充三批路径。
 * 批量化=一个 path 多次 rect/moveTo 后一次 fill/stroke（5000 节点不逐次提交）。 */
export function paintMinimapBitmap(
  ctx: Minimap2DContext,
  model: Pick<MinimapModel, 'nodes' | 'groups' | 'edges'>,
  metrics: MinimapBitmapMetrics,
  colors: MinimapCanvasColors,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, metrics.width, metrics.height);
  ctx.scale(metrics.pixelRatio, metrics.pixelRatio);
  ctx.lineWidth = 1;
  paintRects(ctx, model.groups, colors.group, false);
  paintEdges(ctx, model.edges, colors.edge);
  paintRects(ctx, model.nodes, colors.node, true);
}

type RectView = { x: number; y: number; width: number; height: number };

function paintRects(
  ctx: Minimap2DContext,
  rects: readonly RectView[],
  color: string,
  fill: boolean,
): void {
  if (rects.length === 0) return;
  ctx.beginPath();
  for (const rect of rects) ctx.rect(rect.x, rect.y, rect.width, rect.height);
  if (fill) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.stroke();
  }
}

function paintEdges(
  ctx: Minimap2DContext,
  edges: readonly { x1: number; y1: number; x2: number; y2: number }[],
  color: string,
): void {
  if (edges.length === 0) return;
  ctx.beginPath();
  for (const edge of edges) {
    ctx.moveTo(edge.x1, edge.y1);
    ctx.lineTo(edge.x2, edge.y2);
  }
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** 2D 上下文可用性（票 06）：先看接口构造器——jsdom 有 getContext 方法但无 2D 实现
 * （直接 probe 会刷 "Not implemented" 噪声），构造器缺席即判不可用；有构造器的环境
 * 再真实 probe 一次。不缓存：模块级可变绑定违反多实例隔离静态红线（零共享模块态）。 */
export function canRenderCanvas(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof CanvasRenderingContext2D === 'undefined') return false;
  try {
    return document.createElement('canvas').getContext('2d') !== null;
  } catch {
    return false;
  }
}
