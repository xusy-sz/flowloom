<script>
  /** 观察窗验收页（票 17）·网格视图内容组件：格数按内容区面积推（几何驱动内容），
   * 强调色来自 data.accent；`lod` 指示当前档（'mid' 时只画缩略格）。挂载/卸载计入
   * 宿主计数（低配档整块不挂=内容组件实例归零的演示面）。 */
  import { onMount } from 'svelte';
  import { contentMounted, contentUnmounted } from './observation-content-lifecycle.js';

  let { id, data, width, height, lod } = $props();

  const accent = $derived(typeof data.accent === 'string' ? data.accent : '#2563eb');
  const label = $derived(typeof data['fl:title'] === 'string' ? data['fl:title'] : id);
  const columns = $derived(Math.max(3, Math.round(width / 42)));
  const rows = $derived(Math.max(2, Math.round(height / 40)));
  const cells = $derived(Array.from({ length: columns * rows }, (_, index) => index));
  const tier = $derived(lod === 'mid' ? 'MID' : 'FULL');

  onMount(() => {
    contentMounted();
    return () => contentUnmounted();
  });
</script>

<figure class="obs-grid" data-obs-content="grid" data-obs-node={id} style:--obs-accent={accent}>
  <div class="obs-grid-cells" style={`grid-template-columns: repeat(${columns}, 1fr)`}>
    {#each cells as cell (cell)}
      <span style:opacity={String(0.18 + ((cell * 31) % 68) / 100)}></span>
    {/each}
  </div>
  <figcaption class="obs-grid-chip">
    <span>{label}</span>
    <span class="obs-grid-tier">{tier} · {Math.round(width)}×{Math.round(height)}</span>
  </figcaption>
</figure>

<style>
  .obs-grid {
    position: relative;
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
    border-radius: 0 0 5px 5px;
    background: color-mix(in srgb, var(--obs-accent) 12%, #0f172a);
  }
  .obs-grid-cells {
    position: absolute;
    inset: 6px 6px 22px;
    display: grid;
    gap: 3px;
  }
  .obs-grid-cells span {
    border-radius: 2px;
    background: var(--obs-accent);
  }
  .obs-grid-chip {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 2px 8px;
    background: rgb(2 6 23 / 72%);
    color: #e2e8f0;
    font:
      10px/1.5 ui-monospace,
      monospace;
  }
  .obs-grid-tier {
    color: #f9a8d4;
  }
</style>
