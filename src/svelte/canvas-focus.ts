/** 画布出口焦点行走（票 03，spec §4.3/§5.1）：出口命令的渲染层执行体——把 DOM
 * 焦点移出画布根。候选词表与 LiftOverlay 的可聚焦集同源（`a[href]`/表单控件/
 * iframe/object/embed/contenteditable/非 -1 tabindex），在画布所属文档按 DOM 序
 * 取，跳过画布根及其子树（画布内折叠钮/widget 不是出口站）并过滤 aria-hidden/
 * inert 区。逐个 focus() 后以 `document.activeElement === el` 验证生效——display:none
 * /disabled 等自然落选，无独立可见性探测。本向无候选试对侧，两侧皆无则
 * root.blur()（焦点回 body）。
 *
 * 边界（写进 usage 限制节）：正 tabindex 不重排（DOM 序优先）、不穿 shadow DOM
 * （querySelectorAll 不进入 shadow 树）；焦点移动用默认滚动行为（目标滚入视口）。
 * 本模块只碰焦点，不读图、不改选区/视口。 */
import type { CanvasController } from './controller';

/** 可聚焦词表（LiftOverlay FOCUSABLE 同款——两处同源维护，票 03 不抽公共常量
 * 以免卫星件与出口面互相绑架）。 */
const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** 出口方向：forward=文档序画布之后的下一个；backward=画布之前的上一个。 */
export type CanvasExitDirection = 'forward' | 'backward';

/** DOM 比较位（Node.DOCUMENT_POSITION_FOLLOWING=4；不引全局 Node 保无 DOM 环境
 * 可 import——本模块只在浏览器/jsdom 装配面被调用）。 */
const DOCUMENT_POSITION_FOLLOWING = 4;

/** 在途画布手势（选区 box/drag、连线、reroute 任一）——出口命令此时 no-op，
 * 不产生半截手势；键盘桥 plain Esc 分层也用它区分「取消手势」与「出口」。 */
export function hasActiveCanvasGesture(controller: CanvasController): boolean {
  return (
    controller.getSelectionState().gesture.kind !== 'idle' ||
    controller.getLinkState().gesture.kind !== 'idle' ||
    controller.getRerouteState().gesture.kind !== 'idle'
  );
}

/** 焦点移出画布：成功移到候选返回 true；两侧皆无候选则 root.blur() 返回 false。
 * root 未挂载（undefined）同样返回 false（无焦点可移）。 */
export function focusOutsideCanvas(
  root: HTMLElement | undefined,
  direction: CanvasExitDirection,
): boolean {
  if (root === undefined) return false;
  const doc = root.ownerDocument;
  const { before, after } = partitionCandidates(doc, root);
  const reversedBefore = [...before].reverse();
  const primary = direction === 'forward' ? after : reversedBefore;
  const secondary = direction === 'forward' ? reversedBefore : after;
  if (focusFirst(primary, doc)) return true;
  if (focusFirst(secondary, doc)) return true;
  root.blur(); // 画布内外都无可聚焦站：焦点回 body（不留画布陷阱）
  return false;
}

/** 文档序候选分区：跳过画布根子树与 aria-hidden/inert 区；按文档位置分画布前后。 */
function partitionCandidates(
  doc: Document,
  root: HTMLElement,
): { before: HTMLElement[]; after: HTMLElement[] } {
  const before: HTMLElement[] = [];
  const after: HTMLElement[] = [];
  for (const el of doc.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (root.contains(el) || isHiddenRegion(el)) continue;
    if (root.compareDocumentPosition(el) & DOCUMENT_POSITION_FOLLOWING) after.push(el);
    else before.push(el);
  }
  return { before, after };
}

/** aria-hidden="true" / inert 对整棵子树生效（closest 命中祖先或自身即过滤）。 */
function isHiddenRegion(el: HTMLElement): boolean {
  return el.closest('[aria-hidden="true"], [inert]') !== null;
}

/** 逐个尝试聚焦：focus() 不生效（display:none/disabled 等）则继续下一候选。 */
function focusFirst(candidates: readonly HTMLElement[], doc: Document): boolean {
  for (const el of candidates) {
    el.focus(); // 默认滚动行为：目标滚入视口（不传 preventScroll）
    if (doc.activeElement === el) return true;
  }
  return false;
}
