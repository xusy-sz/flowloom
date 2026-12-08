<script lang="ts">
  /** 边悬停剪断钮（票 14，spec §4.5）：由 edge-tools.svelte.ts 在悬停满约 400ms 后
   * 揭示，定位=边中点画布本地屏幕坐标（绝对定位、不随世界层变换）。只吃自身命中面
   * （pointerdown 阻止冒泡/默认——不抢画布手势、不夺画布焦点），点击经宿主回调删边
   * （恰一张快照）。库零内建颜色：--fl-edge-cut-bg/-border/-fg 带浅色回退。 */
  import type { EdgeCutTarget } from './edge-tools.svelte';

  let { target, onCut }: { target: EdgeCutTarget | undefined; onCut: () => void } = $props();

  function press(e: PointerEvent): void {
    e.preventDefault();
    e.stopPropagation();
  }
</script>

{#if target}
  <button
    type="button"
    class="fl-edge-cut"
    data-fl-edge-cut={target.edgeId}
    style:left={`${target.x}px`}
    style:top={`${target.y}px`}
    tabindex="-1"
    aria-label="剪断连线"
    onpointerdown={press}
    onclick={(e) => {
      e.stopPropagation();
      onCut();
    }}
  >
    <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12" />
    </svg>
  </button>
{/if}

<style>
  /* 定位=边中点：translate 自心居中；只占自身 22px 命中面（不吃画布手势）。 */
  .fl-edge-cut {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--fl-edge-cut-border, #dc2626);
    background: var(--fl-edge-cut-bg, #ffffff);
    color: var(--fl-edge-cut-fg, #dc2626);
    cursor: pointer;
    pointer-events: auto;
    box-shadow: 0 1px 2px rgb(15 23 42 / 0.2);
  }
  .fl-edge-cut svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .fl-edge-cut:focus-visible {
    outline: 2px solid var(--fl-edge-cut-border, #dc2626);
    outline-offset: 1px;
  }
</style>
