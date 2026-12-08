/** 2D 基础边层纯逻辑（票 18，spec §4.15）：简单边分类、auto 阈值、位图指标（DPR 与
 * 8M 像素上限）、视口裁剪与单趟按色批量描边。**零组件状态**——CanvasEdgeLayer.svelte
 * 只做「读环境、拿 context、调函数」薄接线，edge-layer-view 负责响应式场景装配；
 * node 环境与假 context 可直测（规约 §5 卫星件读法）。几何/路径缓存住
 * edge-layer-paths.ts（守 400 行文件红线——本文件只管分类/模式/位图/绘制）。
 *
 * 口径（票 18 主体约束）：
 * - canvas 只画「简单边」的基础描边：复杂边（中继点/宿主内容/选中或悬停/动画中/
 *   手势隐藏/跨线桥/聚焦调暗/邻接选中节点）恒走 SVG——命中、选中钩子、剪断、箭头、
 *   装饰与高亮光晕仍由 SVG 层负责。
 * - 路径 d 串仍由 link-path 的 `edgePathD` 单源装配（与 SVG 逐字同形）；缓存按
 *   **几何修订**（图引用 + 词表 registry + 形状 + 镜头缩放）复用——平移/缩放只换
 *   裁剪矩形并重描，不重建路径串。
 * - 位图按 devicePixelRatio 放大；产物超 8M 像素（或零尺寸）即 `ok:false` 回退
 *   SVG——宁可少一层优化也不炸显存（与 minimap 上限同值，规格 §4.15）。
 * - 视口裁剪恒开：只描与 `visibleGraphRect` 相交的边；无包围盒（悬边）保守保留。 */

import type {
  Bounds,
  CanvasEdge,
  CanvasGraphState,
  CanvasViewport,
  EdgeShape,
  PortSource,
  Size,
} from '../kernel/index';
import { rectsIntersect, visibleGraphRect } from '../kernel/index';
import type { EdgeCanvasPath, EdgeCanvasPathCache } from './edge-layer-paths';
import { canRenderCanvas } from './minimap-canvas';
import {
  CANVAS_BITMAP_MAX_PIXELS,
  canvasBitmapMetrics,
  canvasDevicePixelRatio,
} from './canvas-bitmap';

export { EdgeCanvasPathCache } from './edge-layer-paths';
export type { EdgeCanvasPath } from './edge-layer-paths';

/** 边层档（CanvasView.edgeLayer，票 18）：缺省 svg=1.34.0 行为；canvas 强制；auto
 * 按简单边数阈值选择。 */
export type EdgeLayer = 'svg' | 'canvas' | 'auto';

/** 生效渲染模式（位图不可用/尺寸未发布/超上限时调用方仍落 svg）。 */
export type EdgeCanvasMode = 'svg' | 'canvas';

/** auto 阈值（简单边条数，票 18）：低于阈值时 SVG 的逐边钩子与样式仍是更省的
 * 选择；1000 起切 canvas（5000 边验收目标一侧），宿主可显式 'canvas'/'svg' 覆盖。 */
export const EDGE_LAYER_AUTO_THRESHOLD = 1000;

/** 位图像素上限（票 18，spec §4.15 建议 8M）：实现体住 canvas-bitmap（与小地图
 * 同口径）；本名称保留给既有引用面。 */
export const EDGE_CANVAS_BITMAP_MAX_PIXELS = CANVAS_BITMAP_MAX_PIXELS;

/** 基础描边屏幕宽度（px，票 18）：与 SVG `.fl-edges path` 的 3px 同值——canvas
 * 侧按镜头折算世界单位保持屏幕恒定。 */
export const EDGE_CANVAS_STROKE_PX = 3;

/** 中性描边色回退（票 18）：`--fl-link` 缺席时与 tokens.css 浅色缺省同值。 */
export const EDGE_CANVAS_FALLBACK_COLOR = '#64748b';

/** 分类上下文（票 18）：全部可选——缺省空=图形面全部简单。 */
export interface EdgeComplexityContext {
  /** 选中节点集：邻接选中节点的边带高亮光晕（票 19）——canvas 基础描边不承担。 */
  selectedNodes?: ReadonlySet<string>;
  /** 选中边集（票 13）：data-fl-edge-selected 钩子与光晕在 SVG。 */
  selectedEdges?: ReadonlySet<string>;
  /** 悬停边 id（票 13/14）：悬停钩子与剪断钮在 SVG。 */
  hoveredEdgeId?: string;
  /** 动画 run 新增/退场边（票 12/15）：入场生长要写 SVG 的 d 串与箭头透明度。 */
  animatedEdgeIds?: ReadonlySet<string>;
  /** 手势隐藏边（改连在途）：SVG 侧按 movedEdgeId 隐藏，canvas 不得补画。 */
  hiddenEdgeIds?: ReadonlySet<string>;
  /** 宿主边内容单槽存在（票 15）：单槽全边共用 → 全部边有宿主内容，全量复杂。 */
  hasEdgeComponent?: boolean;
  /** 跨线桥开启（票 53）：桥裁定 O(E²)，canvas 不重算 → 全量复杂（已知限制）。 */
  edgeJump?: boolean;
  /** 聚焦/调暗活跃（票 13）：data-fl-focus/dim 是宿主 CSS 面 → 全量复杂。 */
  focusActive?: boolean;
}

/** 分类只看边身份/端点/中继点（几何无关字段），渲染层投影可直接传。 */
type ClassifiableEdge = Pick<CanvasEdge, 'id' | 'from' | 'to' | 'reroutes'>;

/** 简单边判定（票 18）：无中继点且未被任何 SVG 钩子/装饰面提升。复杂边恒走 SVG。 */
export function isSimpleEdge(edge: ClassifiableEdge, context: EdgeComplexityContext = {}): boolean {
  if ((edge.reroutes?.length ?? 0) > 0) return false;
  if (context.hasEdgeComponent === true || context.edgeJump === true) return false;
  if (context.focusActive === true) return false;
  if (isPromotedEdge(edge.id, context)) return false;
  return !adjacentToSelection(edge, context.selectedNodes);
}

/** SVG 自有钩子面提升：悬停/选中/动画中/手势隐藏（逐边集合查表）。 */
function isPromotedEdge(id: string, context: EdgeComplexityContext): boolean {
  if (context.hoveredEdgeId === id) return true;
  if (context.selectedEdges?.has(id) === true) return true;
  if (context.animatedEdgeIds?.has(id) === true) return true;
  return context.hiddenEdgeIds?.has(id) === true;
}

/** 邻接选中节点（票 19 高亮类）：高亮光晕是 SVG 样式面，canvas 不画。 */
function adjacentToSelection(edge: ClassifiableEdge, selected: ReadonlySet<string> | undefined) {
  if (selected === undefined) return false;
  return selected.has(edge.from.nodeId) || selected.has(edge.to.nodeId);
}

/** 模式解析（票 18）：显式档优先；auto 在简单边数达到阈值且 2D 上下文可用时切
 * canvas；无可画简单边或环境不可用恒 svg（缺省=1.34.0 行为不变）。 */
export function resolveEdgeLayerMode(
  layer: EdgeLayer | undefined,
  eligibleCount: number,
  canvasAvailable = true,
): EdgeCanvasMode {
  if (eligibleCount <= 0) return 'svg';
  if (layer === 'canvas') return canvasAvailable ? 'canvas' : 'svg';
  if (layer === 'auto' && canvasAvailable && eligibleCount >= EDGE_LAYER_AUTO_THRESHOLD) {
    return 'canvas';
  }
  return 'svg';
}

/** 位图指标（票 18）：CSS 尺寸 × DPR 的设备像素产物；零/非有限尺寸或超 8M 像素
 * → `ok:false`（调用方回退 SVG——与 minimap 共用 canvas-bitmap 的 DPR/上限口径，
 * 只是超限姿态取回退而非降采样）。 */
export interface EdgeCanvasBitmap {
  ok: boolean;
  width: number;
  height: number;
  pixelRatio: number;
}

export function edgeCanvasBitmap(css: Size, dpr = 1): EdgeCanvasBitmap {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const cssWidth = Number.isFinite(css.width) && css.width > 0 ? css.width : 0;
  const cssHeight = Number.isFinite(css.height) && css.height > 0 ? css.height : 0;
  if (cssWidth === 0 || cssHeight === 0) {
    return { ok: false, width: 1, height: 1, pixelRatio: safeDpr };
  }
  const metrics = canvasBitmapMetrics({ width: cssWidth, height: cssHeight }, safeDpr);
  return {
    ok: metrics.capped !== true,
    width: metrics.width,
    height: metrics.height,
    pixelRatio: metrics.pixelRatio,
  };
}

/** 当前环境 2D 边层可用性（票 18）：Path2D 与 2D 上下文缺一不可（jsdom 无
 * CanvasRenderingContext2D → minimap 同款构造器探测先短路，不刷 "Not implemented"）。
 * 不缓存模块态：多实例各自探测，环境在挂载时已定型。 */
export function canUseEdgeCanvas(): boolean {
  if (typeof Path2D === 'undefined') return false;
  return canRenderCanvas();
}

/** 当前 devicePixelRatio（票 18）：无 window（node/SSR）回退 1；绘制时点读取。
 * 实现体住 canvas-bitmap（与 minimap 共用单点）。 */
export function edgeCanvasDevicePixelRatio(): number {
  return canvasDevicePixelRatio();
}

/** 场景输入（票 18）：渲染层接线把响应式面归一成这一包——planEdgeCanvas 纯函数
 * 只读、可直测；dpr/canvasAvailable 由组件环境探测注入（纯层不碰 window）。 */
export interface EdgeCanvasScene {
  source: PortSource;
  graph: CanvasGraphState;
  viewport: CanvasViewport;
  viewSize: Size | undefined;
  layer: EdgeLayer | undefined;
  selectedNodes: ReadonlySet<string>;
  selectedEdges: ReadonlySet<string>;
  hoveredEdgeId: string | undefined;
  animatedEdgeIds: ReadonlySet<string> | undefined;
  hiddenEdgeIds: ReadonlySet<string> | undefined;
  hasEdgeComponent: boolean;
  edgeJump: boolean;
  focusActive: boolean;
  edgeShape: EdgeShape | undefined;
  dpr: number;
  canvasAvailable: boolean;
}

/** 渲染计划：模式 + SVG 应撤轨道的边 id + 缓存路径 + 位图/裁剪面（canvas 档）。 */
export interface EdgeCanvasPlan {
  mode: EdgeCanvasMode;
  /** canvas 承担的边 id（简单边全集；SVG 层据此撤掉轨道 path，箭头保留）。 */
  canvasEdgeIds: ReadonlySet<string>;
  /** 几何缓存路径（含被选中/悬停提升的边——绘制时按 canvasEdgeIds 过滤）。 */
  paths: readonly EdgeCanvasPath[];
  bitmap?: EdgeCanvasBitmap;
  rect?: Bounds;
  cssSize?: Size;
  /** 路径缓存累计重建次数（票 18 读数：平移只增绘制、不增重建）。 */
  rebuilds?: number;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();
const SVG_PLAN: EdgeCanvasPlan = { mode: 'svg', canvasEdgeIds: EMPTY_IDS, paths: [] };

/** 计划装配（票 18）：分类 → 模式 → 尺寸/位图/裁剪面可用性 → 缓存路径。任何一
 * 项不可判定（尺寸未发布/jsdom/超上限）都回退 SVG（调用方零特判）。 */
export function planEdgeCanvas(scene: EdgeCanvasScene, cache: EdgeCanvasPathCache): EdgeCanvasPlan {
  const ids = simpleEdgeIds(scene);
  const mode = resolveEdgeLayerMode(scene.layer, ids.size, scene.canvasAvailable);
  if (mode === 'svg') return SVG_PLAN;
  const size = scene.viewSize;
  if (size === undefined) return SVG_PLAN;
  const bitmap = edgeCanvasBitmap(size, scene.dpr);
  if (!bitmap.ok) return SVG_PLAN;
  const rect = visibleGraphRect(scene.viewport, size, 0);
  if (rect === undefined) return SVG_PLAN;
  const paths = cache.paths({
    source: scene.source,
    graph: scene.graph,
    edgeShape: scene.edgeShape,
    scale: scene.viewport.scale,
  });
  return { mode, canvasEdgeIds: ids, paths, bitmap, rect, cssSize: size, rebuilds: cache.rebuilds };
}

/** 简单边 id 集（票 18）：场景归一成分类上下文一趟筛。 */
function simpleEdgeIds(scene: EdgeCanvasScene): ReadonlySet<string> {
  const context: EdgeComplexityContext = {
    selectedNodes: scene.selectedNodes,
    selectedEdges: scene.selectedEdges,
    hoveredEdgeId: scene.hoveredEdgeId,
    animatedEdgeIds: scene.animatedEdgeIds,
    hiddenEdgeIds: scene.hiddenEdgeIds,
    hasEdgeComponent: scene.hasEdgeComponent,
    edgeJump: scene.edgeJump,
    focusActive: scene.focusActive,
  };
  const ids = new Set<string>();
  for (const edge of scene.graph.edges) {
    if (isSimpleEdge(edge, context)) ids.add(edge.id);
  }
  return ids;
}

/** 视口裁剪（票 18）：与剔除矩形闭区间相交才描；无包围盒保守保留（悬边）。 */
export function visibleCanvasPaths(
  paths: readonly EdgeCanvasPath[],
  rect: Bounds,
): readonly EdgeCanvasPath[] {
  return paths.filter((path) => path.bbox === undefined || rectsIntersect(path.bbox, rect));
}

/** Canvas 2D 绘制面最小接口（票 18）：假 context 结构化满足；不把 DOM 类型拖进
 * node 测试。 */
export interface EdgeCanvasPaintContext {
  lineWidth: number;
  strokeStyle: unknown;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  stroke(path?: unknown): void;
}

/** 单趟绘制输入（票 18）：按色分组——同色多边合成一条 d 串一次 stroke（5000 边
 * 不逐条提交）；`pathOf` 注入真 Path2D（测试假对象）。 */
export interface EdgeCanvasPaintInput {
  ctx: EdgeCanvasPaintContext;
  bitmap: EdgeCanvasBitmap;
  scale: number;
  viewport: CanvasViewport;
  rect: Bounds;
  paths: readonly EdgeCanvasPath[];
  ids: ReadonlySet<string>;
  colorOf(typeId: string | undefined): string;
  pathOf(d: string): unknown;
}

/** 绘制统计（data 读数/测试面）。 */
export interface EdgeCanvasPaintStats {
  drawn: number;
  groups: number;
}

/** 单趟描边（票 18）：清底 → 世界→设备变换（canvas 盒住图坐标 offset、内部按
 * scale×DPR 放大）→ 线宽 3/scale 世界单位（屏幕恒定）→ 按色批量 stroke。 */
export function paintEdgeCanvas(input: EdgeCanvasPaintInput): EdgeCanvasPaintStats {
  const { ctx, bitmap, viewport } = input;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, bitmap.width, bitmap.height);
  const scale = input.scale > 0 ? input.scale : 1;
  const ratio = bitmap.pixelRatio;
  ctx.setTransform(
    ratio * scale,
    0,
    0,
    ratio * scale,
    -viewport.offsetX * scale * ratio,
    -viewport.offsetY * scale * ratio,
  );
  ctx.lineWidth = EDGE_CANVAS_STROKE_PX / scale;
  const visible = visibleCanvasPaths(input.paths, input.rect).filter((path) =>
    input.ids.has(path.id),
  );
  const groups = colorGroups(visible, input.colorOf);
  for (const [color, segments] of groups) {
    ctx.strokeStyle = color;
    ctx.stroke(input.pathOf(segments.join(' ')));
  }
  return { drawn: visible.length, groups: groups.size };
}

/** 按色分组（票 18）：同色边的 d 串合成一条命令流——路径子串可多段串联。 */
function colorGroups(
  paths: readonly EdgeCanvasPath[],
  colorOf: (typeId: string | undefined) => string,
): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const path of paths) {
    const color = colorOf(path.typeId);
    const bucket = groups.get(color);
    if (bucket === undefined) groups.set(color, [path.d]);
    else bucket.push(path.d);
  }
  return groups;
}

/** 描边色解析（票 18）：逐 typeId 取 `--fl-link-{typeId}`，缺省回退 `--fl-link`，
 * 再回退中性色。**组件按 typeId 记忆化**——取色只在首次遇到该型或挂载时读
 * computed style，不逐帧读（宿主主题变更需重挂或换型，已知限制）。 */
export function readEdgeCanvasColor(root: Element | undefined, typeId: string | undefined): string {
  if (root === undefined || typeof getComputedStyle !== 'function') {
    return EDGE_CANVAS_FALLBACK_COLOR;
  }
  const style = getComputedStyle(root);
  if (typeId !== undefined && /^[A-Za-z0-9_-]+$/.test(typeId)) {
    const typed = style.getPropertyValue(`--fl-link-${typeId}`).trim();
    if (typed !== '') return typed;
  }
  const base = style.getPropertyValue('--fl-link').trim();
  return base === '' ? EDGE_CANVAS_FALLBACK_COLOR : base;
}

/** 描边色记忆表（票 18）：按 typeId 首次读 computed style、之后查表——绘制帧不摸
 * DOM 样式（组件持实例，不落模块态）。主题变更不感知（需重挂，已知限制）。 */
export class EdgeCanvasColorCache {
  private readonly colors = new Map<string | undefined, string>();

  /** 取色（root 只用于首次解析；换根/换主题不刷新）。 */
  colorOf(root: Element | undefined, typeId: string | undefined): string {
    const known = this.colors.get(typeId);
    if (known !== undefined) return known;
    const color = readEdgeCanvasColor(root, typeId);
    this.colors.set(typeId, color);
    return color;
  }
}
