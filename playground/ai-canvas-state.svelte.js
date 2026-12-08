/** AI canvas 组合示例（票 20）·宿主状态袋：全部能力开关集中一处，载体组件把
 * $state 代理翻译成 CanvasView 的真实公共 props（observation/lod 页同款写法）。
 * 缺省值=验收演示姿态：推荐开启项（吸附/背景/边标签/小地图等）打开，库缺省仍
 * 是 1.34.0 的关；每项都能在页面上切回关态做对照。 */
export function createAiCanvasState(initial = {}) {
  const state = $state({
    content: true,
    nodeStates: true,
    progress: 42,
    animate: true,
    focus: false,
    lift: false,
    readOnly: false,
    snap: true,
    edgeLabels: true,
    history: true,
    minimapMode: 'canvas',
    minimapStats: true,
    zoom: true,
    background: 'dots',
    overlay: true,
    overlayInteractive: false,
    edgeLayer: 'svg',
    gapHandles: false,
    edgeTools: false,
    edgeHidden: false,
    lowLod: false,
    ...initial,
  });
  return state;
}
