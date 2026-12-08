/** 组框八向缩放手势几何（票 12）：屏幕位移→图坐标新框、拖动边锚点吸附（只对边，
 * 复用票 08 computeSnap）与最小尺寸夹取。纯函数零 DOM/零 Svelte，jsdom 与 node 均
 * 可直接测；手势状态与快照收口留在 CanvasGroups。
 *
 * 吸附口径（spec §4.2）：缩放只让**被拖动的边/角**参与对齐——移动矩形退化为零尺
 * 寸锚点（边手柄取边中点、角手柄取角点），computeSnap 的 align 强制 'edges'（不对
 * 中心）；SnapOptions.resize=false 时整段跳过（开关归 CanvasView.snap 对象档）。 */
import { computeSnap } from '../kernel/index';
import type {
  Bounds,
  CanvasGroup,
  ResolvedSnapOptions,
  SnapArena,
  SnapGuide,
  SnapRect,
} from '../kernel/index';

/** 八向手柄（角 4 + 边 4；顺序即渲染/DOM 序）。 */
export type GroupResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const GROUP_RESIZE_HANDLES: readonly GroupResizeHandle[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
];

/** 组框最小边长（图坐标 px）：拖动夹取，防零/负框——成员结算按中心仍可用。 */
export const GROUP_RESIZE_MIN_SIZE = 24;

const EMPTY_GUIDES: readonly SnapGuide[] = [];

/** 组框→Bounds（拖动起点快照）。 */
export function groupBounds(group: Pick<CanvasGroup, 'x' | 'y' | 'width' | 'height'>): Bounds {
  return {
    minX: group.x,
    minY: group.y,
    maxX: group.x + group.width,
    maxY: group.y + group.height,
  };
}

/** Bounds→渲染矩形（预览帧套组框样式用）。 */
export function boundsRect(bounds: Bounds): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  return {
    x: bounds.minX,
    y: bounds.minY,
    width: bounds.maxX - bounds.minX,
    height: bounds.maxY - bounds.minY,
  };
}

/** 拖动帧：起框+屏幕位移折图单位→新框（只动被拖的边/角，最小尺寸夹取）。 */
export function resizeBounds(
  start: Bounds,
  handle: GroupResizeHandle,
  dx: number,
  dy: number,
): Bounds {
  const next = {
    minX: start.minX + (handle.includes('w') ? dx : 0),
    maxX: start.maxX + (handle.includes('e') ? dx : 0),
    minY: start.minY + (handle.includes('n') ? dy : 0),
    maxY: start.maxY + (handle.includes('s') ? dy : 0),
  };
  return clampBounds(next, handle);
}

/** 缩放吸附：候选场关档/resize=false 原样返回；否则被拖边/角对候选节点边对齐。 */
export function snapResizeBounds(
  arena: SnapArena | undefined,
  bounds: Bounds,
  handle: GroupResizeHandle,
  scale: number,
): { bounds: Bounds; guides: readonly SnapGuide[] } {
  if (arena === undefined || !arena.options.resize) return { bounds, guides: EMPTY_GUIDES };
  const result = computeSnap({
    moving: [anchorOf(bounds, handle)],
    candidates: arena.candidates,
    scale,
    options: edgesOnly(arena.options),
  });
  return {
    bounds: applySnap(bounds, handle, result.dx, result.dy),
    guides: result.guides,
  };
}

/** 被拖边/角的零尺寸锚点：computeSnap 只看该点的边锚（min=max=点）。 */
function anchorOf(bounds: Bounds, handle: GroupResizeHandle): SnapRect {
  const x = handle.includes('w')
    ? bounds.minX
    : handle.includes('e')
      ? bounds.maxX
      : (bounds.minX + bounds.maxX) / 2;
  const y = handle.includes('n')
    ? bounds.minY
    : handle.includes('s')
      ? bounds.maxY
      : (bounds.minY + bounds.maxY) / 2;
  return { x, y, width: 0, height: 0 };
}

/** 只认边的吸附选项（缩放不对中心——spec §4.2）。 */
function edgesOnly(options: ResolvedSnapOptions): ResolvedSnapOptions {
  return { ...options, align: 'edges', equalSpacing: false };
}

/** 吸附修正只落到被拖的边/角（另一轴不动），再夹最小尺寸。 */
function applySnap(bounds: Bounds, handle: GroupResizeHandle, dx: number, dy: number): Bounds {
  const next = {
    minX: bounds.minX + (handle.includes('w') ? dx : 0),
    maxX: bounds.maxX + (handle.includes('e') ? dx : 0),
    minY: bounds.minY + (handle.includes('n') ? dy : 0),
    maxY: bounds.maxY + (handle.includes('s') ? dy : 0),
  };
  return clampBounds(next, handle);
}

/** 最小尺寸夹取：固定对侧边，移动被拖边（角手柄两轴各自独立）。 */
function clampBounds(
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  handle: GroupResizeHandle,
): Bounds {
  const next = { ...bounds };
  if (next.maxX - next.minX < GROUP_RESIZE_MIN_SIZE) {
    if (handle.includes('w')) next.minX = next.maxX - GROUP_RESIZE_MIN_SIZE;
    else next.maxX = next.minX + GROUP_RESIZE_MIN_SIZE;
  }
  if (next.maxY - next.minY < GROUP_RESIZE_MIN_SIZE) {
    if (handle.includes('n')) next.minY = next.maxY - GROUP_RESIZE_MIN_SIZE;
    else next.maxY = next.minY + GROUP_RESIZE_MIN_SIZE;
  }
  return next;
}
