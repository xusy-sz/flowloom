<script>
  /** 观察窗验收页（票 17）·帧图片内容组件：`chrome:'content'` 型节点内容区填满
   * 内联 SVG 画面（data.thumb，零网络）。挂载/卸载计入宿主计数——剔除/低配/抬升
   * 三处都靠它取「内容组件实例数」读数。 */
  import { onMount } from 'svelte';
  import { contentMounted, contentUnmounted } from './observation-content-lifecycle.js';

  let { id, data, width, height, lod } = $props();

  const thumb = $derived(typeof data.thumb === 'string' ? data.thumb : '');
  const label = $derived(typeof data['fl:title'] === 'string' ? data['fl:title'] : id);
  const tier = $derived(lod === 'mid' ? 'MID' : 'FULL');

  onMount(() => {
    contentMounted();
    return () => contentUnmounted();
  });
</script>

<figure class="obs-frame" data-obs-content="frame" data-obs-node={id}>
  {#if thumb !== ''}
    <img src={thumb} alt={label} draggable="false" />
  {/if}
  <figcaption class="obs-frame-chip">
    <span>{label}</span>
    <span class="obs-frame-tier">{tier} · {Math.round(width)}×{Math.round(height)}</span>
  </figcaption>
</figure>

<style>
  .obs-frame {
    position: relative;
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
    border-radius: 0 0 5px 5px;
    background: #0f172a;
  }
  .obs-frame img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
  }
  .obs-frame-chip {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 3px 8px;
    background: linear-gradient(transparent, rgb(2 6 23 / 78%));
    color: #e2e8f0;
    font:
      11px/1.5 ui-monospace,
      monospace;
  }
  .obs-frame-tier {
    color: #7dd3fc;
  }
</style>
