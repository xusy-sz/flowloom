/** 2D 边层几何与路径缓存（票 18，自 edge-layer-canvas 抽出守 400 行文件红线）：
 * 简单边的 d 串装配与**几何修订缓存**——键=图引用 × registry 词表 × 边形状 ×
 * 镜头缩放（smoothstep 圆角世界半径按 1/scale 折算，缩放也必须进键）；平移不换键
 * → 同一数组引用零重建。中继边不入画布（复杂边恒走 SVG），故这里只出现无中继点
 * 的边；path 串仍由 link-path 的 `edgePathD` 单源装配，与 SVG 逐字同形。 */

import type {
  Bounds,
  CanvasEdge,
  CanvasGraphState,
  EdgeShape,
  PortSource,
  PortWorld,
  Rect,
  ShapeWorld,
} from '../kernel/index';
import {
  edgeShapeOf,
  edgeWaypoints,
  isInternalCollapsedEdge,
  nodeRectsOf,
  portPositions,
} from '../kernel/index';
import { SMOOTHSTEP_RADIUS_PX, edgePathD } from './link-path';

/** 画布路径（票 18）：d 串与 SVG 单源同形；bbox=两端节点矩形并集（绘制剔除用）。 */
export interface EdgeCanvasPath {
  id: string;
  d: string;
  /** 输出端口词表 typeId（类型色消费；无则中性 --fl-link）。 */
  typeId?: string;
  /** 图坐标包围盒；悬边（端点缺失）无值=保守恒描。 */
  bbox?: Bounds;
}

/** 路径缓存的几何修订输入（票 18）：引用比较——图不可变，任何几何变即新引用；
 * registry 词表换端口/形状也进键（nodeSize/端口锚点随词表）；scale 参与键是因为
 * smoothstep 圆角世界半径按 1/scale 折算。 */
export interface EdgeCanvasGeometryInput {
  source: PortSource;
  graph: CanvasGraphState;
  edgeShape: EdgeShape | undefined;
  scale: number;
}

interface CacheKey {
  registry: PortSource['registry'];
  subgraphs: PortSource['subgraphs'];
  graph: CanvasGraphState;
  edgeShape: EdgeShape | undefined;
  scale: number;
}

/** 几何修订路径缓存（票 18）：键不变返回上一数组（同引用=零重建）；键变整批重算
 * 并记 `rebuilds`（读数/测试面）。实例住 CanvasView 接线闭包，不落模块态。 */
export class EdgeCanvasPathCache {
  private key: CacheKey | undefined;
  private entries: readonly EdgeCanvasPath[] = [];
  private rebuildCount = 0;
  private hitCount = 0;

  /** 取路径（同几何同引用返回）。 */
  paths(input: EdgeCanvasGeometryInput): readonly EdgeCanvasPath[] {
    if (this.key !== undefined && sameGeometry(this.key, input)) {
      this.hitCount += 1;
      return this.entries;
    }
    this.rebuildCount += 1;
    this.key = {
      registry: input.source.registry,
      subgraphs: input.source.subgraphs,
      graph: input.graph,
      edgeShape: input.edgeShape,
      scale: input.scale,
    };
    this.entries = buildPaths(input);
    return this.entries;
  }

  /** 重建次数（测试/浏览器读数）。 */
  get rebuilds(): number {
    return this.rebuildCount;
  }

  /** 缓存命中次数。 */
  get hits(): number {
    return this.hitCount;
  }
}

function sameGeometry(key: CacheKey, input: EdgeCanvasGeometryInput): boolean {
  return (
    key.registry === input.source.registry &&
    key.subgraphs === input.source.subgraphs &&
    key.graph === input.graph &&
    key.edgeShape === input.edgeShape &&
    key.scale === input.scale
  );
}

/** 单批路径装配（票 18）：中继边不入画布（复杂边 SVG）；中继点缺省时 waypoints
 * 只有两端锚点，与 SVG 基础曲线逐字同形。 */
function buildPaths(input: EdgeCanvasGeometryInput): EdgeCanvasPath[] {
  const world: PortWorld = {
    ...input.source,
    nodes: input.graph.nodes,
    nodeIndex: new Map(input.graph.nodes.map((node) => [node.id, node])),
    groups: input.graph.groups,
  };
  const shapes: ShapeWorld = { ...world, edgeShape: input.edgeShape };
  const rects = nodeRectsOf(world, input.graph.nodes);
  const typeIds = outputTypeIdIndex(world, input.graph.edges);
  const scale = input.scale > 0 ? input.scale : 1;
  const radius = SMOOTHSTEP_RADIUS_PX / scale;
  const paths: EdgeCanvasPath[] = [];
  for (const edge of input.graph.edges) {
    // 票 21：折叠组内部边不挂载；跨组边保留并锚定卡片边缘（waypoints 已带组）
    if (isInternalCollapsedEdge(edge, input.graph.groups)) continue;
    if ((edge.reroutes?.length ?? 0) > 0) continue;
    const waypoints = edgeWaypoints(world, edge);
    paths.push({
      id: edge.id,
      d: edgePathD(waypoints, edgeShapeOf(shapes, edge), radius),
      typeId: typeIds.get(`${edge.from.nodeId}:${edge.from.portId}`),
      bbox: edgeBBox(edge, rects),
    });
  }
  return paths;
}

/** 输出端口→词表 typeId 索引（与 link-render 同口径；只展开边实际引用到的源节点）。 */
function outputTypeIdIndex(world: PortWorld, edges: readonly CanvasEdge[]): Map<string, string> {
  const index = new Map<string, string>();
  const seen = new Set<string>();
  for (const edge of edges) {
    const nodeId = edge.from.nodeId;
    if (seen.has(nodeId)) continue;
    seen.add(nodeId);
    const node = world.nodeIndex?.get(nodeId) ?? world.nodes.find((item) => item.id === nodeId);
    if (node === undefined) continue;
    for (const port of portPositions(world, node)) {
      if (port.side === 'output' && port.typeId !== undefined) {
        index.set(`${node.id}:${port.portId}`, port.typeId);
      }
    }
  }
  return index;
}

/** 边包围盒（两端节点矩形并集，图坐标）：贝塞尔控制点/step 拐点都落在端点矩形
 * 并集内（水平切线控制点取半程）——保守裁剪不漏边；悬边 undefined=恒描。 */
function edgeBBox(edge: CanvasEdge, rects: ReadonlyMap<string, Rect>): Bounds | undefined {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const nodeId of [edge.from.nodeId, edge.to.nodeId]) {
    const rect = rects.get(nodeId);
    if (rect === undefined) continue;
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return minX === Infinity ? undefined : { minX, minY, maxX, maxY };
}
