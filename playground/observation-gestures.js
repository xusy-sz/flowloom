/** 观察窗验收页（票 17）·页内手势与读数小件（宿主取证面）：把合成事件派发到
 * 画布根（坐标=画布本地，内部折算 clientX/Y），以及挂载数/内容组件数等 DOM
 * 读数。票 33/49 的页内派发口径同款——IAB/自动化外注打不进时的替代面。 */
import { tick } from 'svelte';
import { graphToScreen, nodeSize, portPositions } from 'flowloom/kernel';

export { tick };

export function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitFor(predicate, timeout = 1600) {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    if (predicate()) return true;
    await wait(40);
  }
  return predicate();
}

export function sourceOf(controller) {
  return { registry: controller.registry, subgraphs: controller.getState().subgraphs };
}

export function nodeById(controller, id) {
  return controller.getState().nodes.find((node) => node.id === id);
}

/** 节点中心的画布本地屏幕点（合成事件坐标）。 */
export function nodeScreenPoint(controller, id) {
  const node = nodeById(controller, id);
  if (node === undefined) return undefined;
  const size = nodeSize(sourceOf(controller), node);
  return graphToScreen(controller.getViewport(), {
    x: node.x + size.width / 2,
    y: node.y + size.height / 2,
  });
}

/** 端口屏幕点（画布本地；端口几何走 kernel 单源）。 */
export function portScreenPoint(controller, id, portId, side) {
  const node = nodeById(controller, id);
  if (node === undefined) return undefined;
  const port = portPositions(sourceOf(controller), node).find(
    (candidate) => candidate.portId === portId && candidate.side === side,
  );
  return port === undefined
    ? undefined
    : graphToScreen(controller.getViewport(), { x: port.x, y: port.y });
}

function clientPoint(root, point) {
  const rect = root.getBoundingClientRect();
  return { clientX: rect.left + point.x, clientY: rect.top + point.y };
}

export function mouseAt(root, type, point, detail = 1) {
  const base = { ...clientPoint(root, point), bubbles: true, detail, button: 0 };
  root.dispatchEvent(new MouseEvent(type, base));
}

export function pointerAt(root, type, point, buttons) {
  const base = {
    ...clientPoint(root, point),
    bubbles: true,
    button: 0,
    buttons,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
  };
  root.dispatchEvent(new PointerEvent(type, base));
}

/** 一次完整指针拖拽（按下—两次移动—抬起）。 */
export function dragOn(root, from, to) {
  pointerAt(root, 'pointerdown', from, 1);
  pointerAt(root, 'pointermove', { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, 1);
  pointerAt(root, 'pointermove', to, 1);
  pointerAt(root, 'pointerup', to, 0);
}

export function keyOn(root, key) {
  root.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }));
}

export function mountedNodes(root) {
  return Number(root.getAttribute('data-fl-mounted-node-count') ?? 0);
}

export function contentCount(root, selector) {
  return root.querySelectorAll(selector).length;
}

export function tierOf(root, id) {
  const node = root.querySelector(`.fl-node[data-fl-node="${id}"]`);
  return node?.getAttribute('data-fl-lod') ?? '—';
}

export function tierCounts(root) {
  const count = (tier) => root.querySelectorAll(`.fl-node[data-fl-lod="${tier}"]`).length;
  return {
    full: count('full'),
    mid: count('mid'),
    low: count('low'),
    edges: root.querySelector('.fl-edges')?.getAttribute('data-fl-lod') ?? '—',
  };
}
