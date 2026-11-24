/** 视口剔除纯函数（票 15，吃 09 §1/§2/§3）：视口图矩形、闭区间相交、节点/组/边
 * 的空间筛选——零 DOM / 零 Svelte / 零依赖（引擎无关红线）。公式与 viewport.ts
 * 文件头同一约定：`screen = (graph − offset) × scale`；overscan 以**屏幕 px** 传入、
 * 内部 `/scale` 折图单位（LiteGraph 图单位余量在低缩放档会缩水，02 §5 记档）。
 *
 * 边界口径：
 * - 节点＝`nodeSize` 矩形 ∩ 剔除矩形（闭区间——贴边不闪）；折叠 / content 档 /
 *   未注册型全走 `nodeSize` 单一源，第一帧即精确（不需要 DOM 测量兜底）。
 * - 组＝组框矩形 ∩ 剔除矩形；不看成员可见性。
 * - 边＝bbox(两端节点矩形 ∪ reroute 点) 外扩 `padPx/scale` ∩ 剔除矩形——**先于**
 *   `edgeWaypoints`/路径串；不按「任一端点可见」或「两端可见」（两种都会漏掉横穿
 *   视口的长边，02 §0.2）。
 * - pinned 恒收入（调用方的正确性钉住集——读屏锚点/编辑中/手势/动画 run/宿主点名）。
 * - 纯函数不碰选区、锁、校验单、nodeStates、只读——全部与剔除正交（09 §8）。
 */
import type { CanvasEdge, CanvasGroup, CanvasNode, CanvasViewport } from './types';
import type { Bounds } from './viewport';
import { nodeRect, nodeSize } from './geometry';
import type { DefSource, Rect } from './geometry';
import type { PortWorld } from './hittest';

/** 边包围盒的屏幕恒定余量（px）：箭头满长 11 + 跨线桥弧半径 7 + 描边半宽 1.5 +
 * 余量 ≈ 20（09 §3 修正 02 的 7.55——那个只覆盖箭头半高，贴边会漏箭头）。 */
export const EDGE_CULL_PAD_PX = 20;

/** 视口图矩形（含四向 overscan；overscan 为屏幕 px）。size 非正或 scale 非正 →
 * undefined（不可判定＝调用方 fail-open 挂全量——jsdom/首帧/晚布局不炸）。 */
export function visibleGraphRect(
  viewport: CanvasViewport,
  size: { width: number; height: number },
  overscanPx: number,
): Bounds | undefined {
  if (size.width <= 0 || size.height <= 0 || viewport.scale <= 0) return undefined;
  const { scale, offsetX, offsetY } = viewport;
  const overscan = overscanPx / scale;
  return {
    minX: offsetX - overscan,
    minY: offsetY - overscan,
    maxX: offsetX + size.width / scale + overscan,
    maxY: offsetY + size.height / scale + overscan,
  };
}

/** 闭区间相交（含贴边——LiteGraph overlapBounding 同向，避免贴边闪一下）。 */
export function rectsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

/** 节点矩形（图坐标域 Bounds 形，供本模块内部相交比较）。 */
function nodeBounds(source: DefSource, node: CanvasNode): Bounds {
  const size = nodeSize(source, node);
  return { minX: node.x, minY: node.y, maxX: node.x + size.width, maxY: node.y + size.height };
}

/** 可见节点（输入序子序列——keyed each 键稳定）；pinned 恒收入。 */
export function visibleNodes(
  source: DefSource,
  nodes: readonly CanvasNode[],
  rect: Bounds,
  pinned?: ReadonlySet<string>,
): CanvasNode[] {
  return nodes.filter(
    (node) => pinned?.has(node.id) === true || rectsIntersect(nodeBounds(source, node), rect),
  );
}

/** 可见组（组框 ∩ 剔除矩形；面包屑在 .fl-world 外，不受影响）。 */
export function visibleGroups(groups: readonly CanvasGroup[], rect: Bounds): CanvasGroup[] {
  return groups.filter((group) =>
    rectsIntersect(
      {
        minX: group.x,
        minY: group.y,
        maxX: group.x + group.width,
        maxY: group.y + group.height,
      },
      rect,
    ),
  );
}

/** 边剔除参数（09 §2）：padPx=屏幕恒定余量（缺省 EDGE_CULL_PAD_PX）；scale=镜头
 * 缩放（余量折图单位）；nodeRects=节点矩形表（可见边相位一次建好复用，缺省内部
 * 自建）；pinnedEdgeIds=手势/动画/宿主钉住边。 */
export interface EdgeCullOptions {
  padPx?: number;
  scale: number;
  nodeRects?: ReadonlyMap<string, Rect>;
  pinnedEdgeIds?: ReadonlySet<string>;
}

/** 节点矩形表（id→Rect；nodeSize/nodeRect 单一源）。可见边粗筛的缺省表与渲染层
 * 剔除接线共用同一实现（票 15 复核：原 svelte/cull-pins 的第二份 copy 已删）。 */
export function nodeRectsOf(source: DefSource, nodes: readonly CanvasNode[]): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  for (const node of nodes) rects.set(node.id, nodeRect(source, node));
  return rects;
}

/** 边包围盒（两端节点矩形 ∪ reroute 点）——无可度量几何（悬边且无中继点）→
 * undefined（调用方保守挂载）；空白集（有端点但无尺寸？不会）返回 undefined 亦同。 */
function edgeBounds(edge: CanvasEdge, rects: ReadonlyMap<string, Rect>): Bounds | undefined {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const take = (x: number, y: number, w: number, h: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  };
  const from = rects.get(edge.from.nodeId);
  if (from !== undefined) take(from.x, from.y, from.width, from.height);
  const to = rects.get(edge.to.nodeId);
  if (to !== undefined) take(to.x, to.y, to.width, to.height);
  for (const point of edge.reroutes ?? []) take(point.x, point.y, 0, 0);
  return minX === Infinity ? undefined : { minX, minY, maxX, maxY };
}

/** 可见边（输入序子序列）：bbox 外扩 padPx/scale 后与剔除矩形相交；pinned 恒收入。
 * 粗筛先于 `edgeWaypoints`/路径串——`link-render` 只在候选边集上算锚点与 d 串。 */
export function visibleEdges(
  world: PortWorld,
  edges: readonly CanvasEdge[],
  rect: Bounds,
  opts: EdgeCullOptions,
): CanvasEdge[] {
  const rects = opts.nodeRects ?? nodeRectsOf(world, world.nodes);
  const pad = (opts.padPx ?? EDGE_CULL_PAD_PX) / (opts.scale > 0 ? opts.scale : 1);
  return edges.filter((edge) => {
    if (opts.pinnedEdgeIds?.has(edge.id) === true) return true;
    const bbox = edgeBounds(edge, rects);
    if (bbox === undefined) return true; // 几何不可度量：保守挂载
    return rectsIntersect(expandBounds(bbox, pad), rect);
  });
}

/** 四向扩张（pad 为图单位）。 */
function expandBounds(rect: Bounds, pad: number): Bounds {
  return {
    minX: rect.minX - pad,
    minY: rect.minY - pad,
    maxX: rect.maxX + pad,
    maxY: rect.maxY + pad,
  };
}
