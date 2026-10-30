<script lang="ts">
  /** 端口标签行内部件（票 22 chrome；票 20 自 CanvasNodes 抽出守 400 行红线）：
   * 行内左入右出对排（ComfyUI NodeSlots 同构）；行心=端口锚点单一几何源
   * （kernel portRowPairs 配对与 portPositions 同式）。只在全量档渲染——
   * 中间/低配档整块不挂（19 §3）。 */
  import { PORT_ROW_HEIGHT, type PortRow } from '../kernel/index';

  let { rows }: { rows: readonly PortRow[] } = $props();
</script>

<div class="fl-node-ports">
  {#each rows as row, i (i)}
    <div class="fl-node-port-row" style:height="{PORT_ROW_HEIGHT}px">
      {#if row.input !== undefined}
        <span class="fl-port-label" data-fl-port-label="in:{row.input.portId}"
          >{row.input.label}</span
        >
      {/if}
      {#if row.output !== undefined}
        <span class="fl-port-label fl-port-label-out" data-fl-port-label="out:{row.output.portId}"
          >{row.output.label}</span
        >
      {/if}
    </div>
  {/each}
</div>

<style>
  .fl-node-ports {
    display: flex;
    flex-direction: column;
    flex: none;
  }
  .fl-node-port-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 0 8px;
    flex: none;
    min-width: 0;
  }
  .fl-port-label {
    max-width: 50%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--fl-fg-muted, #64748b);
    font-size: 12px;
  }
  .fl-port-label-out {
    text-align: right;
  }
</style>
