/** 观察窗验收页（票 17）·宿主状态袋（载体非库面）：$state 代理经载体组件翻译
 * 成 CanvasView 的真实公共 props（focus / cull / lod / lift / readOnly）。真源在
 * 宿主，库只收声明式透传——与 cull/lod 压力页同款写法。 */
export function createObservationState(initial) {
  const state = $state(initial);
  return state;
}
