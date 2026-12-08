/** AI canvas 组合示例（票 20）·运行时单源：自定义边内容组件由 CanvasView 直接实例
 * 化，只收 {edge, selected, hovered, scale}，拿不到宿主闭包；本模块在 demo 启动时
 * 登记 controller/registry，边标签组件据此把端口锚点换成世界坐标标签位置。 */
let runtime;

/** demo 启动登记（早于 CanvasView 挂载）。 */
export function setAiCanvasRuntime(next) {
  runtime = next;
}

/** 边内容组件读面（未启动返回 undefined，组件自然空渲染）。 */
export function getAiCanvasRuntime() {
  return runtime;
}
