/** 测试夹具（票 02）：$state 代理 props——宿主换 input 对象引用或回 undefined 即
 * 触发 CanvasView 重渲（FocusProps 先例同款；mount 直接吃代理，模板读取即订阅）。
 * undefined=不表态、不碰条件槽；对象=声明式写入（部分项缺省只覆盖指定项）。 */
import type { CanvasController } from '../src/svelte/controller';
import type { CanvasInput } from '../src/svelte/input-props';

export interface InputPropsState {
  controller: CanvasController;
  input: CanvasInput | undefined;
}

export function createInputProps(
  controller: CanvasController,
  initial?: CanvasInput,
): InputPropsState {
  const props = $state({ controller, input: initial });
  return props;
}
