<script>
  /** cull 压力页载体（票 15）：把 $state 袋翻译成 CanvasView 的 cull prop——
   * 布尔/对象两档都走真实公共面（缺省关、true 全套缺省、对象档改圈大小）。 */
  import { CanvasView } from 'flowloom/svelte';

  let { controller, state } = $props();
</script>

<div class="cull-app">
  <CanvasView {controller} cull={state.cull ? { overscanPx: state.overscan } : false} />
</div>

<style>
  .cull-app {
    position: absolute;
    inset: 0;
  }
</style>
