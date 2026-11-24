/** 缩放档压力页状态袋（票 20）：$state 代理以 props 贯入载体组件——剔除/缩放档
 * 开关、两档阈值、预设图型与读数由宿主控件改，CanvasView 的 cull/lod prop 随代理
 * 自动重算。写法同 cull-demo-state.svelte.js（状态页先例）。 */
export function createLodState(initial) {
  const state = $state(initial);
  return state;
}
