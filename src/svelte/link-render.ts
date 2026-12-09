/** 连线渲染模型（票 03）：端口锚定曲线/拖动预览/端口点的视图数据准备——纯函数
 * 供 node 环境直测；CanvasView 以单个 derived 消费（组件 script 不膨胀——规约 §7）。
 * 路径串装配住 link-path（票 15 抽出守 400 行红线），几何控制点与分段 waypoints 出自
 * kernel（linkControlPoints/edgeWaypoints——票 11 起分段曲线=waypoints 逐段贝塞尔，
 * 中继点渲染 dots 同源于边数据）；票 52 起形状分派（edge-shape 单源）；票 15 增
 * 可选剔除：粗筛先于锚点与路径串、跨线桥只吃可见集、端口点只给可见节点。票 20
 * 增低配档骨架：路径保留、无箭头/中继点/桥（`detectEdgeJumps` 不执行）、端口点
 * 只给逐节点回全量集；中间档与全量档逐字相同。 */
import type {
  Bounds,
  CanvasEdge,
  CanvasGraphState,
  CanvasNode,
  EdgeShape,
  LinkGesture,
  LodTier,
  Point,
  PortRef,
  PortSide,
  PortSource,
  PortWorld,
  RerouteGesture,
} from '../kernel/index';
import {
  DEFAULT_EDGE_SHAPE,
  collapsedMemberIds,
  edgeShapeOf,
  edgeWaypoints,
  isInternalCollapsedEdge,
  nodeRect,
  portAnchor as anchorOf,
  portPositions,
  rectsIntersect,
  visibleEdges,
  type EdgeCullOptions,
  type ShapeWorld,
} from '../kernel/index';
import { detectEdgeJumps } from './edge-jump';
import { JUMP_RADIUS_PX, jumpEdgePathD, type JumpRadii } from './edge-jump-path';
import { SMOOTHSTEP_RADIUS_PX, arrowPathD, edgePathD } from './link-path';

export { arrowPathD, edgePathD, linkPathD } from './link-path';

/** 端口锚点：边端口的图坐标（kernel portAnchor 单一几何源）；未注册型/词表漂移
 * （端口已不存在）回退节点中心——旧数据遇上新词表不炸（spec story 9 同源姿态）。 */
export function portAnchor(
  source: PortSource,
  graph: CanvasGraphState,
  ref: PortRef,
  side: PortSide,
): Point {
  return anchorOf({ ...source, nodes: graph.nodes }, ref, side);
}

export interface LinkEdgeView {
  id: string;
  d: string;
  /** to 端实心三角箭头（票 35）——d 串出自 arrowPathD（屏幕恒定已按 extras.scale
   * 补偿）；低配档不挂箭头（票 20，19 §5）故为 undefined。 */
  arrow?: string;
  highlighted: boolean;
  typeId?: string;
}

/** 拖线预览视图。 */
export interface LinkPreviewView {
  d: string;
  /** 悬停落点合法性（合法绿/非法红——data 属性供样式与测试；票 51 起读机内
   * gesture.valid 单源：锁面/矩阵/谓词并入红档，连线机悬停跳变时评估）。 */
  valid: boolean;
}

/** 端口点视图（注册表驱动逐节点展开；key=节点:侧:端口 供 each 键控；typeId=词表
 * 可选透传——渲染层类型色消费，票 22；nodeId/nodeTypeId=票 04 宿主样式钩——按型
 * 隐藏不可见端口点，DOM 面不收窄几何/命中）。 */
export interface PortDotView {
  key: string;
  nodeId: string;
  nodeTypeId: string;
  x: number;
  y: number;
  side: PortSide;
  typeId?: string;
}

/** 中继点视图（票 11；key=边 id:序 供 each 键控与命中标识）。 */
export interface RerouteDotView {
  key: string;
  x: number;
  y: number;
  /** 在途拖拽高亮（reroute 机手势正抓此点）。 */
  active: boolean;
}

/** 连线渲染面（CanvasView 单 derived 消费的整包视图数据）。 */
export interface LinkRenderModel {
  edges: LinkEdgeView[];
  /** 拖线预览（仅在途手势时非 undefined）。 */
  preview: LinkPreviewView | undefined;
  ports: PortDotView[];
  /** 中继点（含改连在途被隐藏边的点一并隐藏）。 */
  reroutes: RerouteDotView[];
}

/** 单趟备齐连线渲染面：既有边分段曲线+中继点 dots、拖动预览、端口点——分途
 * 组装（edgeViews/previewView/portDotViews），主线只做投影与分派。extras=可选
 * 状态一包（兼合参数红线）：reroute 机态+选中集（缺省 idle+空集——选中邻接边
 * 高亮的投影面，票 19）+镜头缩放（缺省 1——箭头/圆角屏幕恒定补偿面，票 35/52）
 * +边形状全局缺省（缺省 'bezier' 零行为变化，票 52）。 */
export interface LinkRenderExtras {
  reroute?: RerouteGesture;
  selected?: ReadonlySet<string>;
  scale?: number;
  /** 边形状全局缺省（票 52）：词表 per-type 覆盖优先（from 侧挂源）。 */
  edgeShape?: EdgeShape;
  /** 跨线桥开关（票 53）：全边交叉裁定+跳边 d 串插半圆弧（id 字典序大者跳）；
   * 缺省 false 零行为变化（纯图面风格约定——不进 kernel/图数据）。 */
  edgeJump?: boolean;
  /** 视口剔除（票 15，09 §2/§6）：rect=剔除矩形，其余=边粗筛参数（nodeRects 由
   * CanvasView 接线层一遍建好复用）；缺省=关（全量行为逐字不变）。 */
  cull?: EdgeCullOptions & { rect: Bounds };
  /** 缩放档基准值（票 20，19 §5）：仅 `'low'` 退化边配件（无箭头/中继点/桥，
   * 端口点只给回全量节点）；缺省/`'full'`/`'mid'` 逐字同今天。 */
  lod?: LodTier;
  /** 低配档端口点保留集（逐节点回全量的节点 id——19 §5「端口点只给回全量节点」）。
   * 只在 `lod:'low'` 时有意义。 */
  lodFullNodeIds?: ReadonlySet<string>;
}

export function linkRenderModel(
  source: PortSource,
  graph: CanvasGraphState,
  gesture: LinkGesture,
  extras: LinkRenderExtras = {},
): LinkRenderModel {
  // 节点索引一遍建（票 15 裁定 B）：逐边锚点 O(1)，粗筛与 portAnchor 共用。
  const nodeIndex = new Map(graph.nodes.map((node) => [node.id, node]));
  const world: PortWorld = { ...source, nodes: graph.nodes, nodeIndex, groups: graph.groups };
  // 折叠组成员隐藏集（票 10）：成员节点上的边与端口点不挂载（图数据不动）。
  const hiddenNodes = collapsedMemberIds(graph.groups);
  const scale = extras.scale ?? 1;
  const shapes: ShapeWorld = { ...world, edgeShape: extras.edgeShape };
  const radius = SMOOTHSTEP_RADIUS_PX / (scale > 0 ? scale : 1);
  const movedEdgeId = gesture.kind === 'drag' ? gesture.movedEdgeId : undefined;
  const reroute = extras.reroute ?? { kind: 'idle' };
  const grabKey = reroute.kind === 'drag' ? `${reroute.edgeId}:${reroute.index}` : undefined;
  const { edges, reroutes } = edgeViews(world, graph, {
    movedEdgeId,
    grabKey,
    selected: extras.selected ?? new Set(),
    scale,
    shapes,
    radii: {
      corner: radius,
      jump: extras.edgeJump === true ? JUMP_RADIUS_PX / (scale > 0 ? scale : 1) : 0,
    },
    edgeJump: extras.edgeJump === true,
    cull: extras.cull,
    low: extras.lod === 'low',
    hiddenNodes,
  });
  return {
    edges,
    reroutes,
    preview: previewView(world, gesture, previewShape(shapes, gesture), radius),
    ports: portDotViews(world, graph, extras, hiddenNodes),
  };
}

/** 隐藏/高亮/形状/跨线桥投影一包（改连在途被隐藏边的曲线与中继点一并隐藏；选中
 * 邻接边高亮；scale=箭头屏幕恒定补偿票 35；shapes/radii.corner=每边形状解析与
 * 圆角世界半径票 52；edgeJump/radii.jump=全边交叉裁定与弧半径票 53；cull=边粗筛）。 */
interface EdgeViewFilters {
  movedEdgeId: string | undefined;
  grabKey: string | undefined;
  selected: ReadonlySet<string>;
  scale: number;
  shapes: ShapeWorld;
  radii: JumpRadii;
  edgeJump: boolean;
  cull: (EdgeCullOptions & { rect: Bounds }) | undefined;
  /** 低配档骨架（票 20）：无箭头/中继点/桥（`detectEdgeJumps` 不执行）。 */
  low: boolean;
  /** 折叠组成员隐藏集（票 10）：任一端点在组的边不挂载。 */
  hiddenNodes: ReadonlySet<string>;
}

/** 既有边分段曲线+箭头+中继点 dots（形状分派：每边生效形状=from 侧词表>全局缺省；
 * 跨线桥=可见边集一趟两两裁定——有跳段的边走 edge-jump 发射器重建 d；剔除开启时
 * 粗筛**先于** waypoints/锚点/路径串，桥随之只吃可见集）。 */
function edgeViews(
  world: PortWorld,
  graph: CanvasGraphState,
  filters: EdgeViewFilters,
): Pick<LinkRenderModel, 'edges' | 'reroutes'> {
  const edges: LinkEdgeView[] = [];
  const dots: RerouteDotView[] = [];
  const candidates = candidateEdges(world, graph, filters);
  const outputTypeIds = outputTypeIdIndex(world, candidates); // 边循环外
  const visible = edgeWaypointsOf(world, candidates, filters.shapes);
  // 跨线桥（票 53）：可见边集两两裁定——id 字典序大者跳（与位移/输入序无关）；低配
  // 档骨架不跑 O(E²) 检测（票 20，19 §5——`detectEdgeJumps` 不执行）
  const cuts =
    filters.edgeJump && !filters.low
      ? detectEdgeJumps(
          visible.map(({ edge, waypoints, shape }) => ({ id: edge.id, waypoints, shape })),
        )
      : undefined;
  for (const { edge, waypoints, shape } of visible) {
    const edgeCuts = cuts?.get(edge.id);
    edges.push({
      id: edge.id,
      d:
        edgeCuts === undefined
          ? edgePathD(waypoints, shape, filters.radii.corner)
          : jumpEdgePathD(waypoints, shape, filters.radii, edgeCuts),
      arrow: filters.low ? undefined : arrowPathD(waypoints, filters.scale, shape),
      highlighted: filters.selected.has(edge.from.nodeId) || filters.selected.has(edge.to.nodeId),
      typeId: outputTypeIds.get(`${edge.from.nodeId}:${edge.from.portId}`),
    });
    if (!filters.low) dots.push(...rerouteDotViews(edge, filters.grabKey));
  }
  return { edges, reroutes: dots };
}

/** 候选边：剔除粗筛先行（bbox 相交，**先于**锚点/路径串），再摘改连在途的隐藏边
 * （曲线与中继点一并隐藏）与折叠组相关边（票 10）。 */
function candidateEdges(
  world: PortWorld,
  graph: CanvasGraphState,
  filters: EdgeViewFilters,
): readonly CanvasEdge[] {
  const culled =
    filters.cull === undefined
      ? graph.edges
      : visibleEdges(world, graph.edges, filters.cull.rect, filters.cull);
  return culled.filter(
    (edge) =>
      edge.id !== filters.movedEdgeId &&
      // 票 21：只隐藏两端同属一个折叠组的内部边；跨组边保留（端点锚点走卡片边缘）
      !isInternalCollapsedEdge(edge, graph.groups),
  );
}

/** 候选边 → waypoints/生效形状（唯一的几何展开点——剔除后只对候选边调用）。 */
function edgeWaypointsOf(
  world: PortWorld,
  edges: readonly CanvasEdge[],
  shapes: ShapeWorld,
): { edge: CanvasEdge; waypoints: readonly Point[]; shape: EdgeShape }[] {
  return edges.map((edge) => ({
    edge,
    waypoints: edgeWaypoints(world, edge),
    shape: edgeShapeOf(shapes, edge),
  }));
}

/** 输出端口→词表 typeId 索引（键=`nodeId:portId`）——portPositions 单一几何源
 * 顺带投影；只展开候选边实际引用到的源节点（剔除开启时随可见集收缩）。 */
function outputTypeIdIndex(world: PortWorld, edges: readonly CanvasEdge[]): Map<string, string> {
  const index = new Map<string, string>();
  const seen = new Set<string>();
  for (const edge of edges) {
    const nodeId = edge.from.nodeId;
    if (seen.has(nodeId)) continue;
    seen.add(nodeId);
    const node = nodeOf(world, nodeId);
    if (node === undefined) continue;
    for (const port of portPositions(world, node)) {
      if (port.side === 'output' && port.typeId !== undefined) {
        index.set(`${node.id}:${port.portId}`, port.typeId);
      }
    }
  }
  return index;
}

/** 节点查找（票 15 裁定 B）：索引优先、未收录回退线性 find。 */
function nodeOf(world: PortWorld, id: string) {
  return world.nodeIndex?.get(id) ?? world.nodes.find((node) => node.id === id);
}

function rerouteDotViews(edge: CanvasEdge, grabKey: string | undefined): RerouteDotView[] {
  return (edge.reroutes ?? []).map((point, i) => {
    const key = `${edge.id}:${i}`;
    return { key, x: point.x, y: point.y, active: key === grabKey };
  });
}

/** 拖线预览形状（票 52 连带）：起线端口所属节点型词表声明 > 全局缺省（同解析
 * 优先级——预览与落成边同形，所见即所连）。 */
function previewShape(shapes: ShapeWorld, gesture: LinkGesture): EdgeShape {
  if (gesture.kind !== 'drag') return DEFAULT_EDGE_SHAPE;
  return edgeShapeOf(shapes, { from: portRefOf(gesture.origin) });
}

/** 拖动预览（origin 端口→指针图坐标；形状=previewShape 解析；valid=机内合法判
 * 单源读数[票 51]，渲染层零重算零校验单注入——锁面/矩阵/谓词红档自然并入）。 */
function previewView(
  world: PortWorld,
  gesture: LinkGesture,
  shape: EdgeShape,
  radius: number,
): LinkPreviewView | undefined {
  if (gesture.kind !== 'drag') return undefined;
  const a = anchorOf(world, portRefOf(gesture.origin), gesture.origin.side);
  return { d: edgePathD([a, gesture.current], shape, radius), valid: gesture.valid };
}

/** 端口点（注册表驱动，逐节点展开——typeId 词表可选透传随行；nodeId/nodeTypeId
 * 为宿主样式钩随行）。剔除开启时只展开与剔除矩形相交的节点（被剔除节点的端口点
 * 不可能在视口内——09 §3）。低配档（票 20，19 §5）只给逐节点回全量的节点：
 * 低配块无端口点，回全量节点保留「先点选、再拉线」路径。 */
function portDotViews(
  world: PortWorld,
  graph: CanvasGraphState,
  extras: LinkRenderExtras,
  hiddenNodes: ReadonlySet<string>,
): PortDotView[] {
  const ports: PortDotView[] = [];
  // 低配档无回全量节点=零端口点：省掉全图 portPositions 展开（19 §5）
  if (extras.lod === 'low' && (extras.lodFullNodeIds?.size ?? 0) === 0) return ports;
  for (const node of graph.nodes) {
    if (hiddenNodes.has(node.id)) continue; // 折叠组成员端口点不挂载（票 10）
    if (!portNodeVisible(world, node, extras)) continue;
    for (const port of portPositions(world, node)) {
      ports.push({
        key: `${node.id}:${port.side}:${port.portId}`,
        nodeId: node.id,
        nodeTypeId: node.typeId,
        x: port.x,
        y: port.y,
        side: port.side,
        typeId: port.typeId,
      });
    }
  }
  return ports;
}

/** 端口点候选节点：剔除矩形相交，且低配档只给逐节点回全量集（19 §5）。 */
function portNodeVisible(world: PortWorld, node: CanvasNode, extras: LinkRenderExtras): boolean {
  if (extras.cull !== undefined && !nodeInRect(world, node, extras.cull)) return false;
  return extras.lod !== 'low' || extras.lodFullNodeIds?.has(node.id) === true;
}

/** 节点是否与剔除矩形相交（nodeRects 命中免第二次 nodeSize；闭区间同口径）。 */
function nodeInRect(
  world: PortWorld,
  node: CanvasNode,
  cull: EdgeCullOptions & { rect: Bounds },
): boolean {
  const known = cull.nodeRects?.get(node.id);
  if (known !== undefined) {
    return rectsIntersect(
      { minX: known.x, minY: known.y, maxX: known.x + known.width, maxY: known.y + known.height },
      cull.rect,
    );
  }
  const rect = nodeRect(world, node);
  return rectsIntersect(
    { minX: rect.x, minY: rect.y, maxX: rect.x + rect.width, maxY: rect.y + rect.height },
    cull.rect,
  );
}

/** 命中面 PortRef 换算（预览固定端锚定用）。 */
function portRefOf(hit: { nodeId: string; portId: string }): PortRef {
  return { nodeId: hit.nodeId, portId: hit.portId };
}
