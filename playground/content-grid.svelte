<script lang="ts">
  /** 内容组件活例（票 04 载体页）：网格视图——尺寸切换经 applyExternal 写
   * CanvasNode.width/height（content 档几何归宿主），内容组件随重渲染收到新的
   * 内容区 props（宽=nodeSize.width、高=高-24）。格数随尺寸自适应（几何驱动的
   * 内容重排），角标显示当前内容区尺寸。 */
  import type { NodeContentProps } from 'flowloom/svelte';

  let { width, height, data }: NodeContentProps = $props();

  /** 格数：按内容区面积开方估算（纯呈现，不写 data）。 */
  const cellCount = $derived(Math.max(4, Math.round(Math.sqrt(width * height) / 14) ** 2));
  const cells = $derived(Array.from({ length: cellCount }, (_, i) => i));
  const accent = $derived(typeof data.accent === 'string' ? data.accent : '#2563eb');
</script>

<div
  class="content-grid"
  data-fl-content-grid
  data-fl-content-size={`${width}x${height}`}
>
  <div class="grid-cells" style:--fl-grid-accent={accent}>
    {#each cells as i (i)}
      <span style:opacity={String(0.25 + ((i * 37) % 60) / 100)}></span>
    {/each}
  </div>
  <span class="grid-size">{width} × {height}</span>
</div>

<style>
  .content-grid {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: 0 0 5px 5px;
    background: color-mix(in srgb, var(--fl-fg-muted, #64748b) 8%, transparent);
  }
  .grid-cells {
    position: absolute;
    inset: 6px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(18px, 1fr));
    gap: 3px;
  }
  .grid-cells span {
    border-radius: 2px;
    background: var(--fl-grid-accent, #2563eb);
  }
  .grid-size {
    position: absolute;
    right: 6px;
    bottom: 4px;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--fl-node-bg, #fff);
    color: var(--fl-fg-muted, #64748b);
    font:
      10px/1.6 ui-monospace,
      monospace;
    pointer-events: none;
  }
</style>
