<script lang="ts">
  /** 世界坐标 overlay 槽（票 01 建缝；票 19 填宿主 Snippet，spec §4.14）：宿主标注/
   * 网格/HUD 在 `.fl-world` 变换层内排版——平移缩放经世界层单一 transform 随动，
   * 不伪造节点、不进图/undo/序列化。缺省 wrapper `pointer-events:none`（不抢画布
   * 手势）；`interactive=true` 切 `auto`，命中与内部手势全归宿主（装饰子件自行设
   * none，需要画布不接同一事件时自行 stopPropagation）。层序由父层插入点钉死：
   * 节点之后、卫星 UI 之前，不提供 z-index 配置。`overlay` 未传=零 DOM（无
   * wrapper 影响布局）。无 Svelte 上下文的宿主不能用 Snippet 槽，改用自定义
   * 节点/卫星件。 */
  import type { Snippet } from 'svelte';

  let {
    overlay,
    interactive = false,
  }: { overlay?: Snippet; interactive?: boolean } = $props();
</script>

{#if overlay}
  <div
    class="fl-overlay"
    data-fl-overlay
    style:pointer-events={interactive ? 'auto' : 'none'}
  >
    {@render overlay()}
  </div>
{/if}

<style>
  /* 世界坐标叠加面（票 19）：绝对定位满铺世界层，脱离文档流（不参与布局）；
   * 坐标原点=世界原点（.fl-world 变换容器），宿主内容直接写图坐标。无 z-index：
   * 绘制序由 DOM 插入点决定（节点之后、卫星件之前）。 */
  .fl-overlay {
    position: absolute;
    inset: 0;
  }
</style>
