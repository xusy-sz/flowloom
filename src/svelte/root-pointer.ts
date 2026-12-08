/** 画布根指针监听（票 08/10/14 复核 P1）：edge-hover / group-hover / edge-tools
 * 三处曾各自手写同一段「pointermove 折算画布本地屏幕点 + pointerleave 清空」的
 * add/remove 对——此处收成单点。根元素晚绑定/重挂仍由调用方 `$effect` 的返回值
 * 收口（本函数只负责一个根实例的挂/卸）。 */
import type { Point } from '../kernel/index';
import { elementRect } from './input-normalize';

/** 挂根指针监听：move 收画布本地屏幕点（事件原样透传供 pointerType 等读取）；
 * 返回清理函数（根缺省=空清理）。 */
export function bindRootPointer(
  root: HTMLElement | undefined,
  move: (point: Point, event: PointerEvent) => void,
  leave: () => void,
): () => void {
  if (root === undefined) return () => {};
  const el = root;
  const onMove = (event: PointerEvent): void => {
    const rect = elementRect(el);
    move({ x: event.clientX - rect.left, y: event.clientY - rect.top }, event);
  };
  const onLeave = (): void => leave();
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  return () => {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerleave', onLeave);
  };
}
