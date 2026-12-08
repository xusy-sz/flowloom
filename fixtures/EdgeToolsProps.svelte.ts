/** 测试夹具（票 14）：$state 代理 props——宿主翻转 edgeTools/edgeHidden 即触发
 * CanvasView 重渲（ReadOnlyProps 先例同款；mount 直接吃代理，模板读取即订阅）。 */
import type { CanvasController } from '../src/svelte/controller';

export interface EdgeToolsPropsState {
  controller: CanvasController;
  edgeTools: boolean | undefined;
  edgeHidden: boolean | undefined;
}

export function createEdgeToolsProps(
  controller: CanvasController,
  edgeTools?: boolean,
  edgeHidden?: boolean,
): EdgeToolsPropsState {
  const props = $state({ controller, edgeTools, edgeHidden });
  return props;
}
