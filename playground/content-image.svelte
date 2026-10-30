<script lang="ts">
  /** 内容组件活例（票 04 载体页）：图片预览——宿主按 typeId 注册进
   * CanvasView.nodeComponents，内容区（标题条以下）整块交给它。data.src 为图片
   * 地址（本页传内联 SVG data URI，零网络依赖）；图片自设 draggable=false（内容
   * 包裹默认不吞 pointer——拖动/框选照常走画布）。 */
  import type { NodeContentProps } from 'flowloom/svelte';

  let { data }: NodeContentProps = $props();

  /** 图片地址（宿主数据不设信：非串/空串走占位面，不炸）。 */
  const src = $derived(typeof data.src === 'string' && data.src !== '' ? data.src : undefined);
  const alt = $derived(typeof data.alt === 'string' ? data.alt : '图片预览');
</script>

<div class="content-image" data-fl-content-image>
  {#if src !== undefined}
    <img {src} {alt} draggable="false" />
  {:else}
    <span>（data.src 未设）</span>
  {/if}
</div>

<style>
  .content-image {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border-radius: 0 0 5px 5px;
    background: color-mix(in srgb, var(--fl-fg-muted, #64748b) 10%, transparent);
    color: var(--fl-fg-muted, #64748b);
    font-size: 12px;
  }
  .content-image img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    user-select: none;
  }
</style>
