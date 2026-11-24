/** 外部新节点落位阶梯几何（票 34，自 external.ts 分出守 400 行红线；票 16 插入
 * below 档）：四级阶梯（票 29 裁 4，票 16 §1）的纯几何计算——复用放置路既有算法面
 * （placeConnected 的 record 内部算法=派生尺寸 nodeSize 折半定心，同源消费；被占
 * 步进为票内核既有语义后的新定：仓内无既有占位步进算法，定确定性 +x 线性步进记档
 * 票 34 Resolution）。below=锚正下方一档（x=宿主 x ?? 锚左缘、y=锚底+
 * AUTO_LAYOUT_GAP_Y，尺寸吃 nodeSize；允许重叠、缺锚降档不抛错——与 near 同纪律）。
 * 近旁提示=near/below 运单说明（只在递单这一刻存在——不落节点身、不进 undo/
 * semanticHash，票 28「旁边递进来不落库」同纪律）。 */
import type { CanvasGraphState, CanvasNode } from './types';
import type { DefSource, Rect, Size } from './geometry';
import { nodeRect, nodeSize, nodesBounding } from './geometry';
import { nodeById } from './graph';
import { AUTO_LAYOUT_GAP_Y } from './layout';
import type { ExternalNodeChange } from './external';
import type { Point } from './viewport';

/** 近旁/默认档的「一步」间距（图坐标 px——与 AUTO_LAYOUT_GAP_X 同值的横向呼吸位）。 */
export const EXTERNAL_PLACE_GAP = 60;

/** 四级阶梯造节点：坐标照用（存储坐标=左上角）→below→近旁→确定性默认。width/
 * height（票 04 content 档）=新客自带尺寸：落存储形并作阶梯候选尺寸（重叠检查/
 * 垂直居中按该尺寸算——未递的一侧走词表缺省）。below 档只吃锚尺寸（既有算法）。 */
export function externalNode(
  source: DefSource,
  graph: CanvasGraphState,
  entry: ExternalNodeChange,
  typeId: string,
): CanvasNode {
  const size = sizeFields(entry);
  if (entry.x !== undefined && entry.y !== undefined) {
    return {
      id: entry.id,
      typeId,
      x: entry.x,
      y: entry.y,
      ...size,
      data: { ...(entry.data ?? {}) },
    };
  }
  const below = entry.below === undefined ? undefined : nodeById(graph, entry.below);
  if (below !== undefined) {
    const spot = belowSpot(source, below, entry.x);
    return { id: entry.id, typeId, x: spot.x, y: spot.y, ...size, data: { ...(entry.data ?? {}) } };
  }
  const anchor = entry.near === undefined ? undefined : nodeById(graph, entry.near);
  const candidate = candidateSize(source, typeId, size);
  const spot =
    anchor === undefined
      ? defaultSpot(source, graph, candidate)
      : nearSpot(source, graph, anchor, candidate);
  return { id: entry.id, typeId, x: spot.x, y: spot.y, ...size, data: { ...(entry.data ?? {}) } };
}

/** 节点单宽高键投影（只取递单字段——未递的一侧走词表缺省/常量）。 */
function sizeFields(entry: ExternalNodeChange): { width?: number; height?: number } {
  const size: { width?: number; height?: number } = {};
  if (entry.width !== undefined) size.width = entry.width;
  if (entry.height !== undefined) size.height = entry.height;
  return size;
}

/** 阶梯第 2 档：锚正下方一档——x=宿主 x ?? 锚左缘、y=锚底+纵向间隙；不扫占用
 * （重叠=宿主把两客挂同锚的可见 bug，不报错）。 */
function belowSpot(source: DefSource, anchor: CanvasNode, hostX: number | undefined): Point {
  const rect = nodeRect(source, anchor);
  return { x: hostX ?? rect.x, y: rect.y + rect.height + AUTO_LAYOUT_GAP_Y };
}

/** 候选新客尺寸（注册表+递单尺寸驱动——未注册型/未递尺寸走词表缺省同放置路）。 */
function candidateSize(
  source: DefSource,
  typeId: string,
  size: { width?: number; height?: number },
): Size {
  return nodeSize(source, { id: '', typeId, x: 0, y: 0, ...size, data: {} });
}

/** 阶梯第 3 档：锚右缘一步、垂直居中锚心；落点被占沿 +x 步进（步幅=新宽+一步）。 */
function nearSpot(
  source: DefSource,
  graph: CanvasGraphState,
  anchor: CanvasNode,
  size: Size,
): Point {
  const rect = nodeRect(source, anchor);
  let x = rect.x + rect.width + EXTERNAL_PLACE_GAP;
  const y = rect.y + rect.height / 2 - size.height / 2;
  const stride = size.width + EXTERNAL_PLACE_GAP;
  while (graph.nodes.some((n) => rectsOverlap(nodeRect(source, n), { x, y, ...size }))) {
    x += stride;
  }
  return { x, y };
}

/** 阶梯第 4 档：内容包围盒右外缘一步、垂直居中（右缘之外无客必空免占检查）；空图
 * 落原点。确定性：只吃图内容不吃镜头/时间——同态同单重放恒同。 */
function defaultSpot(source: DefSource, graph: CanvasGraphState, size: Size): Point {
  if (graph.nodes.length === 0) return { x: 0, y: 0 };
  const bounds = nodesBounding(source, graph.nodes);
  return {
    x: bounds.x + bounds.width + EXTERNAL_PLACE_GAP,
    y: bounds.y + bounds.height / 2 - size.height / 2,
  };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
