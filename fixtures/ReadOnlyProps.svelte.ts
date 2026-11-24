/** 测试夹具（票 14）：$state 代理 props——宿主换 readOnly 值即触发 CanvasView
 * 重渲（FocusProps 先例同款；mount 直接吃代理，模板读取即订阅）。undefined=
 * 不表态、不碰槽。 */
import type { CanvasController } from '../src/svelte/controller';

export interface ReadOnlyPropsState {
  controller: CanvasController;
  readOnly: boolean | undefined;
}

export function createReadOnlyProps(
  controller: CanvasController,
  initial?: boolean,
): ReadOnlyPropsState {
  const props = $state({ controller, readOnly: initial });
  return props;
}
