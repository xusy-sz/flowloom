/** AI canvas 组合示例（票 20）·页内探针：吸附参考线、只读拦截、小地图悬浮统计的
 * 可点按钮与浏览器断言共用一组真实指针事件（画布根派发，走公开归一化输入面）。
 * 探针只做读数，不绕过 controller 门面——与 integration2 的 fire 驱动同口径。 */
import { graphToScreen, nodeSize } from 'flowloom/kernel';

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

/** 指针事件（synthetic MouseEvent 走 pointer* 事件名；canvas-pointer 同款驱动）。 */
function fire(canvas, type, point, buttons = 1) {
  canvas.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
      button: 0,
      buttons,
    }),
  );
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
  fire(canvas, 'pointerup', { x: start.x + dx, y: start.y + dy }, 0);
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
  fire(canvas, 'pointerup', { x: start.x + dx, y: start.y }, 0);
  const after = nodeOf(controller, request.id).x;
  return { before, after, targetX: target.x, guides, dx, scale };
}

/** 只读探针：在当前位置拖 id；只读开=x 不变，关=x 变化。 */
function readOnlyProbeOf(context, request) {
  const run = dragNodeOf(context, { id: request.id, dx: request.dx ?? 60, dy: 0, steps: 4 });
  if (run === undefined) return undefined;
  return { readOnly: context.controller.isReadOnly(), ...run };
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
    hoverMinimap: () => hoverMinimapOf(context.container),
    fit: (margin) => fitOf(context.controller, margin),
  };
}
