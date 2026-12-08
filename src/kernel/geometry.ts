/** 节点几何基元：默认尺寸与占位矩形（渲染与命中测试共用的单一几何源）。
 * 票 21 起尺寸=派生单源：有 widgets 词表项的节点按 def 现算长高长宽（不写
 * layout.wh——旧档复原自动长高、序列化面不新增存储）。
 * 票 22 chrome 行化：端口标签行入高度公式（标题条+端口行+widget 块三段叠加
 * ——ComfyUI slots→widgets 纵向栈同构）——端口零控件节点也走派生；零端口
 * 零控件仍存储形原样（无行可派生）。票 26 折叠分支：折叠态高=标题条+底 padding
 * 常量（宽不变）——派生公式分支非 CSS 藏行，禁 display:none（盒契约）。
 * 票 04 content 档：`chrome:'content'` 型走精确尺寸档——`node.width/height` >
 * `defaultSize` > 默认常量（跳过 WIDGET_MIN_WIDTH/端口行/widget 块/折叠分支），
 * 高度下限=标题条高（标题条恒在，节点身份优先）；default 档零变化。 */
import type {
  CanvasNode,
  CanvasSubgraph,
  NodeChrome,
  NodeLowTier,
  NodeTypeDef,
  PortDef,
  WidgetDef,
} from './types';
import type { NodeRegistry } from './registry';
import type { Bounds } from './viewport';
import { effectiveNodeDef } from './subgraph-ports';

export const NODE_DEFAULT_WIDTH = 160;
export const NODE_DEFAULT_HEIGHT = 48;

/** 派生尺寸查询源（=hittest PortSource 同形：注册表+保留型合成参照——端口与
 * 尺寸共用同一 def 解析，单一几何源不破）。 */
export interface DefSource {
  registry: NodeRegistry;
  subgraphs?: readonly CanvasSubgraph[];
}

/** 三段形（标题条+widget 行列）标题条高（图坐标 px）。 */
export const NODE_HEADER_HEIGHT = 24;
/** 端口标签行高（票 22 chrome：行心锚定源——ComfyUI NODE_SLOT_HEIGHT=20 同构）。 */
export const PORT_ROW_HEIGHT = 20;
/** 单 widget 行步进（含行间间隙——ComfyUI 20+4 同构）。 */
export const WIDGET_ROW_HEIGHT = 24;
/** textarea 固定行数（v1 不做内容撑高——EXPANDING 策略悬置）。 */
export const WIDGET_TEXTAREA_ROWS = 3;
/** widget 块尾 padding（块末与节点底缘的留白）。 */
export const WIDGET_BLOCK_TAIL = 8;
/** 有 widgets 节点最小宽（控件面需要；宽度策略票内原型裁定的默认档）。 */
export const WIDGET_MIN_WIDTH = 240;
/** 折叠态节点高（票 26）：标题条 24+底 padding 8——折叠分支的派生高手算单源
 * （常量值=标题条+底 padding 几何读数定，票内原型裁定档；宽不变=展开派生宽原样）。 */
export const WIDGET_COLLAPSED_HEIGHT = NODE_HEADER_HEIGHT + WIDGET_BLOCK_TAIL;

/** 单 widget 行高：textarea=3 行，其余内建/自定义型=单行。 */
export function widgetRowHeight(def: WidgetDef): number {
  return def.kind === 'textarea' ? WIDGET_ROW_HEIGHT * WIDGET_TEXTAREA_ROWS : WIDGET_ROW_HEIGHT;
}

/** widget 块高=Σ行高+尾 padding；空表=0（无 widget 不占高）。 */
export function widgetBlockHeight(widgets: readonly WidgetDef[]): number {
  if (widgets.length === 0) return 0;
  return widgets.reduce((sum, w) => sum + widgetRowHeight(w), 0) + WIDGET_BLOCK_TAIL;
}

/** 节点的词表 widget 声明（经 effectiveNodeDef 单源解析——保留型合成 def 无
 * widgets 即不供件）。 */
export function nodeWidgets(source: DefSource, node: CanvasNode): readonly WidgetDef[] {
  return effectiveNodeDef(source.registry, source.subgraphs ?? [], node)?.widgets ?? [];
}

/** 节点类别色（票 22 词表可选字段透传）：def.color 原样可达渲染层（标题带染色
 * 消费）；未声明/未注册/保留型=undefined 走中性 token——内核只搬运不解释。 */
export function nodeCategoryColor(source: DefSource, node: CanvasNode): string | undefined {
  return effectiveNodeDef(source.registry, source.subgraphs ?? [], node)?.color;
}

/** 节点端口两表（effectiveNodeDef 单源：渲染层端口标签行与内核锚定共用——
 * 未注册型零端口，回退显示不参与端口交互）。 */
export function nodePorts(
  source: DefSource,
  node: CanvasNode,
): { inputs: readonly PortDef[]; outputs: readonly PortDef[] } {
  const def = effectiveNodeDef(source.registry, source.subgraphs ?? [], node);
  return def === undefined
    ? { inputs: [], outputs: [] }
    : { inputs: def.inputs, outputs: def.outputs };
}

/** 端口标签行数（两侧端口数取大——行内左入右出对排，ComfyUI NodeSlots 同构）。 */
export function portRowCount(source: DefSource, node: CanvasNode): number {
  const { inputs, outputs } = nodePorts(source, node);
  return Math.max(inputs.length, outputs.length);
}

/** 端口行配对（票 22 chrome）：第 i 行=左入 inputs[i] 与右出 outputs[i] 对排
 * （缺位空挂——单侧独占行）；渲染层端口标签行消费，行心=端口锚点同一几何源。 */
export interface PortRow {
  input?: PortDef;
  output?: PortDef;
}

export function portRowPairs(source: DefSource, node: CanvasNode): PortRow[] {
  const { inputs, outputs } = nodePorts(source, node);
  return Array.from({ length: portRowCount(source, node) }, (_, i) => ({
    input: inputs[i],
    output: outputs[i],
  }));
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

export function nodeSize(source: DefSource, node: CanvasNode): Size {
  const def = effectiveNodeDef(source.registry, source.subgraphs ?? [], node);
  // content 档（票 04）：精确尺寸——跳过 widget 最小宽/端口行/widget 块/折叠分支；
  // 高度下限=标题条高（标题条恒在——用户裁定：节点身份优先）。
  if (def?.chrome === 'content') return exactSize(node, def.defaultSize);
  return derivedSize(def, node);
}

/** content 档精确尺寸（票 04）：显式 width/height > defaultSize > 默认常量；
 * 高度下限=标题条高。 */
function exactSize(node: CanvasNode, defSize: { width: number; height: number } | undefined): Size {
  const { width, height } = baseSize(node, defSize);
  return { width, height: Math.max(NODE_HEADER_HEIGHT, height) };
}

/** default 档派生尺寸（票 21/22/26 既有公式零变化）：defaultSize 只作下限基础。 */
function derivedSize(def: NodeTypeDef | undefined, node: CanvasNode): Size {
  const widgets = def?.widgets ?? [];
  const rows = def === undefined ? 0 : Math.max(def.inputs.length, def.outputs.length);
  const { width, height } = baseSize(node, def?.defaultSize);
  const derivedWidth = widgets.length > 0 ? Math.max(width, WIDGET_MIN_WIDTH) : width;
  // 折叠分支（票 26）：宽不变、高=折叠常量——存储形下限被折叠高取代（折叠是收缩
  // 态，展开 floor 语义不适用）；零端口零控件同受折叠态辖（机制服状态不看词表面）。
  if (node.collapsed === true) {
    return { width: derivedWidth, height: WIDGET_COLLAPSED_HEIGHT };
  }
  if (widgets.length === 0 && rows === 0) return { width, height };
  return {
    width: derivedWidth,
    height: Math.max(
      height,
      NODE_HEADER_HEIGHT + rows * PORT_ROW_HEIGHT + widgetBlockHeight(widgets),
    ),
  };
}

/** 基础尺寸（票 04 单点）：显式 node.width/height > 词表 defaultSize > 默认常量。
 * content 档=精确尺寸来源；default 档=派生公式的下限基础（零变化）。 */
function baseSize(node: CanvasNode, defSize: { width: number; height: number } | undefined): Size {
  return {
    width: node.width ?? defSize?.width ?? NODE_DEFAULT_WIDTH,
    height: node.height ?? defSize?.height ?? NODE_DEFAULT_HEIGHT,
  };
}

/** 节点 chrome 档（票 04）：未注册/保留型合成 def/未声明=default——坏值回退安全档
 * （color/edgeShape 同款姿态）。渲染层选内容组件与端口锚点分支共用单源。 */
export function nodeChrome(source: DefSource, node: CanvasNode): NodeChrome {
  return effectiveNodeDef(source.registry, source.subgraphs ?? [], node)?.chrome === 'content'
    ? 'content'
    : 'default';
}

/** 低配档形态解析（票 17，spec §4.16）：仅 chrome:'content' 型可声明
 * lowTier:'content'——default 型声明按 'block'（槽只属于内容档）；未注册/保留型
 * 合成 def 缺省 'block'（1.34.0 根零子树零变化）。渲染层低配分支与测试共用单源。 */
export function nodeLowTier(source: DefSource, node: CanvasNode): NodeLowTier {
  const def = effectiveNodeDef(source.registry, source.subgraphs ?? [], node);
  return def?.chrome === 'content' && def.lowTier === 'content' ? 'content' : 'block';
}

/** 内容区尺寸（票 04）：标题条以下整块——渲染层内容组件 props 与 content 端口锚点
 * 共用。高度下限 0（标题条吃掉全部高度时退化空内容区）。仅在 content 档有意义。 */
export function nodeContentSize(source: DefSource, node: CanvasNode): Size {
  const size = nodeSize(source, node);
  return { width: size.width, height: Math.max(0, size.height - NODE_HEADER_HEIGHT) };
}

export function nodeRect(source: DefSource, node: CanvasNode): Rect {
  const size = nodeSize(source, node);
  return { x: node.x, y: node.y, ...size };
}

/** 节点集占位包围盒（≥1 节点必有值）——组框（票 09）与子图转换占位（票 10）
 * 共用的单一几何源。 */
export function nodesBounding(source: DefSource, nodes: readonly CanvasNode[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const rect = nodeRect(source, node);
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Rect→Bounds（四边式；票 10/12/13 复核 P1 的规范换算单点——组折叠/组缩放/
 * 序列化/缩放手势共用，免各写一份 minX/maxX 手算）。 */
export function rectToBounds(rect: Rect): Bounds {
  return {
    minX: rect.x,
    minY: rect.y,
    maxX: rect.x + rect.width,
    maxY: rect.y + rect.height,
  };
}

/** Bounds→Rect（左上角+正宽高；调用方负责 min≤max 的形状守卫——本函数不做
 * 规范化，坏档守卫留在各消费面）。 */
export function boundsToRect(bounds: Bounds): Rect {
  return {
    x: bounds.minX,
    y: bounds.minY,
    width: bounds.maxX - bounds.minX,
    height: bounds.maxY - bounds.minY,
  };
}

/** 矩形集并集包围盒（多选/整组拖动按整体吸附、组框+散选混合盒共用单点）：
 * 输入非空时恒有值；调用方保证非空（空集返回零矩形，不抛）。 */
export function unionRect(rects: readonly Rect[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** 闭区间相交（含贴边——剔除/让位/裁剪口径，避免贴边闪一下）。框选的严格相交
 * （贴边不算）另见 hittest 的框选内联判定：两者语义不同，故不共用一个名字。 */
export function rectsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

/** 展开框形状守卫（宿主管道不设信：四边有限数且 min≤max）。组折叠与序列化回读
 * 共用单点（票 10/13 复核 P1）。 */
export function isValidBounds(bounds: Bounds | undefined): bounds is Bounds {
  if (bounds === undefined) return false;
  const values = [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY];
  return values.every(Number.isFinite) && bounds.maxX >= bounds.minX && bounds.maxY >= bounds.minY;
}
