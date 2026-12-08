/** 背景 props 反应式夹具（票 02）：$state 代理 props——宿主运行时换
 * `background` 对象/切 variant/关闭即触发 CanvasView 重渲（FocusProps 先例同款）。 */
import type { BackgroundOptions } from '../src/svelte/background-props';
import type { CanvasController } from '../src/svelte/controller';

export interface BackgroundPropsState {
  controller: CanvasController;
  background: BackgroundOptions | undefined;
}

export function createBackgroundProps(
  controller: CanvasController,
  initial?: BackgroundOptions,
): BackgroundPropsState {
  const props = $state({ controller, background: initial });
  return props;
}
