<script lang="ts">
  /** 框选矩形渲染层（集成期自 CanvasView 抽出守 400 行红线——CanvasGroups 先例）：
   * 两点手势→规范矩形（kernel boxRect 单一几何源）；纯呈现、pointer-events: none，
   * 不合成画布事件。 */
  import { boxRect, type SelectionGesture } from '../kernel/index';

  let { gesture }: { gesture: Extract<SelectionGesture, { kind: 'box' }> } = $props();
  const rect = $derived(boxRect(gesture));
</script>

<div
  class="fl-selection-box"
  data-fl-selection-box
  style:left="{rect.x}px"
  style:top="{rect.y}px"
  style:width="{rect.width}px"
  style:height="{rect.height}px"
></div>

<style>
  /* 选中框（票 04）：世界坐标层矩形；帧族 border-box 在 CanvasView 帧族规则组 */
  .fl-selection-box {
    position: absolute;
    box-sizing: border-box;
    border: 1px solid var(--fl-selection, #2563eb);
    background: color-mix(in srgb, var(--fl-selection, #2563eb) 8%, transparent);
    pointer-events: none;
  }
</style>
