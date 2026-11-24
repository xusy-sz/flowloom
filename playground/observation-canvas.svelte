<script>
  /** 观察窗验收页（票 17）·CanvasView 载体：把宿主 $state 袋翻译成八项能力用到的
   * 真实公共 props。`readOnly` 恒 true（观察窗姿态）；`lod.selectionFull:false`
   * （21/22 裁定：选中只留选中视觉、底层保持当前档，细节卡独占全量）；`focus`
   * 由宿主谱系推导后换引用更新。右键菜单只有一项宿主语义项——库零预置。 */
  import { CanvasView } from 'flowloom/svelte';
  import ObservationContentFrame from './observation-content-frame.svelte';
  import ObservationContentGrid from './observation-content-grid.svelte';

  let { controller, state, animation, onStartFrom } = $props();

  const nodeComponents = {
    frame: ObservationContentFrame,
    grid: ObservationContentGrid,
  };

  const contextMenuItems = (hit) =>
    hit.kind === 'node'
      ? [{ label: '从这里开始看', run: () => onStartFrom?.(hit.nodeId) }]
      : [];

  const lodProp = $derived(state.lod ? { selectionFull: false } : false);
</script>

<div class="obs-canvas">
  <CanvasView
    {controller}
    {nodeComponents}
    {contextMenuItems}
    {animation}
    focus={state.focus}
    cull={state.cull}
    lod={lodProp}
    lift={state.lift}
    readOnly={state.readOnly}
  />
</div>

<style>
  .obs-canvas {
    position: absolute;
    inset: 0;
  }
</style>
