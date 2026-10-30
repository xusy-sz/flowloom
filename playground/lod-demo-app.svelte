<script>
  /** lod 压力页载体（票 20）：把 $state 袋翻译成 CanvasView 的真实公共面——
   * `cull`（布尔/对象）与 `lod`（false / 三档对象 / 两档 midBelowScale:false）。
   * 内容型节点注册演示内容组件（低配档整块不挂=图片解码内存释放的演示面）。 */
  import { CanvasView } from 'flowloom/svelte';
  import LodDemoContent from './lod-demo-content.svelte';

  let { controller, state } = $props();
  const nodeComponents = { stage: LodDemoContent };
  const lodOptions = $derived({
    lowBelowScale: state.low,
    midBelowScale: state.midOn ? state.mid : false,
  });
</script>

<div class="lod-app">
  <CanvasView
    {controller}
    cull={state.cull}
    lod={state.lod ? lodOptions : false}
    {nodeComponents}
  />
</div>

<style>
  .lod-app {
    position: absolute;
    inset: 0;
  }
</style>
