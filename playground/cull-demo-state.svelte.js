/** cull 压力页状态袋（票 15）：$state 代理对象以 props 贯入载体组件——剔除开关、
 * 保留圈（屏幕 px）与缩放由宿主控件改，CanvasView 的 cull prop 随代理自动重算。
 * 写法同 status-state.svelte.js（status 票 33 先例）。 */
export function createCullState(initial) {
  const state = $state(initial);
  return state;
}
