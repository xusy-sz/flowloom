/** AI canvas 组合示例（票 20）·页内探针：吸附参考线、只读拦截、小地图悬浮统计的
 * 可点按钮与浏览器断言共用一组真实指针事件（画布根派发，走公开归一化输入面）。
 * 探针只做读数，不绕过 controller 门面——与 integration2 的 fire 驱动同口径。 */
import {
  edgeShapeOf,
  edgeWaypoints,
  graphToScreen,
  nodeSize,
  shapePolyline,
} from 'flowloom/kernel';

/** 图节点记录（缺位 undefined）。 */
function nodeOf(controller, id) {
  return controller.getState().nodes.find((node) => node.id === id);
}

/** 画布根（CanvasView 自渲染的 .fl-canvas）。 */
function canvasOf(container) {
  return container().querySelector('.fl-canvas');
}

/** 节点中心页坐标（图坐标→屏幕→加画布 rect；派发 MouseEvent 用）。 */
function centerOf(controller, registry, canvas, node) {
  const graph = controller.getState();
  const size = nodeSize({ registry, subgraphs: graph.subgraphs }, node);
  const local = graphToScreen(controller.getViewport(), {
    x: node.x + size.width / 2,
    y: node.y + size.height / 2,
  });
  const rect = canvas.getBoundingClientRect();
  return { x: local.x + rect.left, y: local.y + rect.top };
}

/** 指针事件（synthetic MouseEvent 走 pointer* 事件名；init 可携 buttons/修饰键）。 */
function fire(canvas, type, point, init = {}) {
  const { buttons = 1, ...rest } = init;
  canvas.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
      button: 0,
      buttons,
      ...rest,
    }),
  );
}

/** 点选节点（可增选）：按下+松开——选区是交互态，零图变零快照。 */
function clickNodeOf(context, id, additive = false) {
  const { controller, registry, container } = context;
  const canvas = canvasOf(container);
  const node = nodeOf(controller, id);
  if (canvas === null || node === undefined) return undefined;
  const point = centerOf(controller, registry, canvas, node);
  fire(canvas, 'pointerdown', point, { ctrlKey: additive });
  fire(canvas, 'pointerup', point, { buttons: 0, ctrlKey: additive });
  return point;
}

/** 真拖拽：pointerdown→多步 move→pointerup；返回位移前后坐标（只读被拦时相等）。 */
function dragNodeOf(context, request) {
  const { controller, registry, container } = context;
  const { id, dx, dy, steps = 6 } = request;
  const canvas = canvasOf(container);
  const node = nodeOf(controller, id);
  if (canvas === null || node === undefined) return undefined;
  const start = centerOf(controller, registry, canvas, node);
  const before = { x: node.x, y: node.y };
  fire(canvas, 'pointerdown', start);
  for (let i = 1; i <= steps; i++) {
    fire(canvas, 'pointermove', { x: start.x + (dx * i) / steps, y: start.y + (dy * i) / steps });
  }
  fire(canvas, 'pointerup', { x: start.x + dx, y: start.y + dy }, { buttons: 0 });
  const after = nodeOf(controller, id);
  return { before, after: { x: after.x, y: after.y }, moved: after.x !== before.x };
}

/** 吸附探针：把 id 左缘拖到 target 左缘 +2 屏幕 px；吸附开时读得参考线并回正。 */
function snapProbeOf(context, request) {
  const { controller, registry, container } = context;
  const canvas = canvasOf(container);
  const node = nodeOf(controller, request.id);
  const target = nodeOf(controller, request.targetId);
  if (canvas === null || node === undefined || target === undefined) return undefined;
  const start = centerOf(controller, registry, canvas, node);
  const scale = controller.getViewport().scale;
  const dx = (target.x - node.x) * scale + 2;
  const before = node.x;
  fire(canvas, 'pointerdown', start);
  fire(canvas, 'pointermove', { x: start.x + dx, y: start.y });
  const guides = controller.getSnapGuides().length;
  fire(canvas, 'pointerup', { x: start.x + dx, y: start.y }, { buttons: 0 });
  const after = nodeOf(controller, request.id).x;
  return { before, after, targetX: target.x, guides, dx, scale };
}

/** 只读探针：在当前位置拖 id；只读开=x 不变，关=x 变化。 */
function readOnlyProbeOf(context, request) {
  const run = dragNodeOf(context, { id: request.id, dx: request.dx ?? 60, dy: 0, steps: 4 });
  if (run === undefined) return undefined;
  return { readOnly: context.controller.isReadOnly(), ...run };
}

/** Alt 单击探针（票 03 复核 P0）：只选中、不克隆、零快照。 */
function altClickProbeOf(context, id) {
  const point = clickNodeOf(context, id);
  if (point === undefined) return undefined;
  const { controller, container } = context;
  const canvas = canvasOf(container);
  const before = controller.getState().nodes.length;
  const undoBefore = controller.canUndo();
  fire(canvas, 'pointerdown', point, { altKey: true });
  fire(canvas, 'pointerup', point, { buttons: 0, altKey: true });
  return {
    before,
    after: controller.getState().nodes.length,
    snapshot: controller.canUndo() !== undoBefore,
    selected: controller.getSelectionState().selected.size,
  };
}

/** Alt 拖拽复制探针（票 03 复核 P0）：选 id → Alt 按下 → 多步移动（越 3px）→ 松开。
 * 返回克隆前后计数、原节点与副本坐标（原节点应不动、副本随指针偏移）。 */
function altDragProbeOf(context, request) {
  const point = clickNodeOf(context, request.id);
  if (point === undefined) return undefined;
  const { controller, container } = context;
  const canvas = canvasOf(container);
  const node = nodeOf(controller, request.id);
  const before = controller.getState().nodes.length;
  const original = { x: node.x, y: node.y };
  const steps = 4;
  fire(canvas, 'pointerdown', point, { altKey: true });
  for (let i = 1; i <= steps; i++) {
    fire(
      canvas,
      'pointermove',
      { x: point.x + (request.dx * i) / steps, y: point.y + (request.dy * i) / steps },
      { altKey: true },
    );
  }
  const after = controller.getState().nodes.length;
  fire(canvas, 'pointerup', { x: point.x + request.dx, y: point.y + request.dy }, { buttons: 0 });
  const selected = [...controller.getSelectionState().selected];
  const copy = selected.length === 1 ? nodeOf(controller, selected[0]) : undefined;
  const source = nodeOf(controller, request.id);
  return {
    mode: 'alt-drag',
    before,
    after,
    original: { x: source.x, y: source.y },
    originalStart: original,
    copy: copy === undefined ? null : { x: copy.x, y: copy.y },
    selected: selected.length,
  };
}

/** Mod+D 探针：选中 id 后走命令面（默认一档偏移、恰一张快照）。 */
function duplicateCommandOf(context, id) {
  if (clickNodeOf(context, id) === undefined) return undefined;
  const { controller } = context;
  const before = controller.getState().nodes.length;
  const ids = controller.duplicateSelection();
  const copyId = ids === undefined ? undefined : [...ids][0];
  const copy = copyId === undefined ? undefined : nodeOf(controller, copyId);
  return {
    mode: 'mod+d',
    before,
    after: controller.getState().nodes.length,
    copy: copy === undefined ? null : { x: copy.x, y: copy.y },
    selected: ids?.size ?? 0,
  };
}

/** 批量连线探针（票 16）：点选 prompt + Ctrl 加选 image → 连到 targetId。 */
function batchConnectOf(context, targetId) {
  const { controller } = context;
  if (clickNodeOf(context, 'prompt') === undefined) return undefined;
  clickNodeOf(context, 'image', true);
  const result = controller.connectSelectionTo({ nodeId: targetId });
  return {
    target: targetId,
    created: result.created,
    skipped: result.skipped,
    edges: controller.getState().edges.length,
    sources: controller.getSelectionState().selected.size,
  };
}

/** 边中点（图坐标）：形状折线弧长中点——与悬停剪断按钮同一几何源。 */
function edgeMidpointOf(controller, registry, edgeId) {
  const graph = controller.getState();
  const edge = graph.edges.find((candidate) => candidate.id === edgeId);
  if (edge === undefined) return undefined;
  const world = { registry, subgraphs: graph.subgraphs, nodes: graph.nodes };
  const shape = edgeShapeOf(world, edge);
  const waypoints = edgeWaypoints(world, edge);
  const points = [];
  for (let i = 0; i + 1 < waypoints.length; i++) {
    const segment = shapePolyline(waypoints[i], waypoints[i + 1], shape);
    points.push(...(i === 0 ? segment : segment.slice(1)));
  }
  return polylineMidpoint(points);
}

/** 折线弧长中点（零长退化取首点）。 */
function polylineMidpoint(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(...deltaOf(points[i - 1], points[i]));
  if (total === 0) return points[0];
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const length = Math.hypot(...deltaOf(points[i - 1], points[i]));
    if (walked + length >= total / 2) {
      const t = (total / 2 - walked) / length;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t,
      };
    }
    walked += length;
  }
  return points[points.length - 1];
}

function deltaOf(from, to) {
  return [to.x - from.x, to.y - from.y];
}

/** 间距手柄演示：点选同列两节点（log/review）——v1 手柄只认同排/同列普通节点。 */
function selectNodesOf(context, ids) {
  let point;
  ids.forEach((id, index) => {
    if (index === 0) point = clickNodeOf(context, id);
    else clickNodeOf(context, id, true);
  });
  return {
    selected: context.controller.getSelectionState().selected.size,
    ok: point !== undefined,
  };
}

/** 悬停边中点（屏坐标派发 pointermove）：剪断钮 400ms 后由页面 await 读数。 */
function hoverEdgeOf(context, edgeId) {
  const { controller, registry, container } = context;
  const canvas = canvasOf(container);
  const midpoint = edgeMidpointOf(controller, registry, edgeId);
  if (canvas === null || midpoint === undefined) return false;
  const local = graphToScreen(controller.getViewport(), midpoint);
  const rect = canvas.getBoundingClientRect();
  fire(canvas, 'pointermove', { x: local.x + rect.left, y: local.y + rect.top }, { buttons: 0 });
  return true;
}

/** 边选中探针：宿主 selectEdge（替换选中、零图变零快照）。 */
function selectEdgeOf(context, edgeId) {
  const { controller } = context;
  const ok = controller.selectEdge(edgeId);
  return { edgeId, ok, selected: controller.getSelectedEdges().length };
}

/** Delete 探针：派发 Delete 键（节点+边同一张快照；只读拦截）。 */
function deleteSelectionOf(context) {
  const { controller } = context;
  const edgesBefore = controller.getState().edges.length;
  controller.dispatchInput({ type: 'key-down', key: 'Delete', modifiers: [] });
  return {
    edgesBefore,
    edgesAfter: controller.getState().edges.length,
    selected: controller.getSelectionState().selected.size,
    selectedEdges: controller.getSelectedEdges().length,
  };
}

/** 小地图悬浮（stats 只在 hovered 时计算）：派发 pointerenter 后由调用方等一帧。 */
function hoverMinimapOf(container) {
  const el = container().querySelector('[data-fl-minimap]');
  if (el === null) return false;
  el.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false }));
  return true;
}

/** 适配全图（视图尺寸未发布时返回 false，由 demo 重试）。 */
function fitOf(controller, margin = 60) {
  const size = controller.viewSize.get();
  if (size === undefined || size.width <= 0 || size.height <= 0) return false;
  return controller.fitView(size.width, size.height, margin);
}

/** 建探针组：container() 返回承载 CanvasView + 卫星件的页面根。 */
export function createProbes(context) {
  return {
    canvasEl: () => canvasOf(context.container),
    nodeOf: (id) => nodeOf(context.controller, id),
    screenPoint(id) {
      const canvas = canvasOf(context.container);
      const node = nodeOf(context.controller, id);
      return canvas === null || node === undefined
        ? undefined
        : centerOf(context.controller, context.registry, canvas, node);
    },
    dragNode: (id, dx, dy, steps) => dragNodeOf(context, { id, dx, dy, steps }),
    snapProbe: (id, targetId) => snapProbeOf(context, { id, targetId }),
    readOnlyProbe: (id, dx) => readOnlyProbeOf(context, { id, dx }),
    altClick: (id) => altClickProbeOf(context, id),
    altDrag: (id, dx, dy) => altDragProbeOf(context, { id, dx, dy }),
    duplicateCommand: (id) => duplicateCommandOf(context, id),
    batchConnect: (targetId) => batchConnectOf(context, targetId),
    selectNodes: (ids) => selectNodesOf(context, ids),
    hoverEdge: (edgeId) => hoverEdgeOf(context, edgeId),
    selectEdge: (edgeId) => selectEdgeOf(context, edgeId),
    deleteSelection: () => deleteSelectionOf(context),
    hoverMinimap: () => hoverMinimapOf(context.container),
    fit: (margin) => fitOf(context.controller, margin),
  };
}
