/** 测试夹具（票 13）：$state 代理 props——宿主换 focus 对象引用即触发 CanvasView
 * 重渲（StateBag 先例同款；mount 直接吃代理，模板读取即订阅）。focus 缺省不传=
 * 属性面关闭，null=显式关闭（两种关闭形都测）。 */
import type { CanvasController } from '../src/svelte/controller';
import type { FocusSet } from '../src/svelte/focus-props';

export interface FocusPropsState {
  controller: CanvasController;
  focus: FocusSet | null | undefined;
}

export function createFocusProps(
  controller: CanvasController,
  initial?: FocusSet | null,
): FocusPropsState {
  const props = $state({ controller, focus: initial });
  return props;
}
