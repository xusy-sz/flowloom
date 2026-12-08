<script lang="ts">
  /** 多选批量连线连接柄渲染件（票 16，spec §4.13）：世界坐标层内一枚按钮柄+
   * 拖动预览线；几何/手势/落点全住 batch-connect-view.svelte.ts（本件只做模板
   * 与指针接线，CanvasView 外置先例同款）。根铺满、pointer-events:none（空白
   * 穿透给画布手势），仅按钮 auto 取命中；柄按压自吞冒泡（视图 start 内
   * stopPropagation）——不破坏节点拖动/框选/边选中。按钮是原生 button，
   * aria-label/title 同源；预览线复用 link-path 的贝塞尔串，valid 只作颜色档
   * （最终兼容性仍由内核连接校验逐条裁量）。不吃 tokens.css：新 token
   * --fl-connect-handle/-bg 带浅色回退（宿主可覆写）。 */
  import type { BatchConnectHandleView } from './batch-connect-view.svelte';

  let { view }: { view: BatchConnectHandleView } = $props();

  const TEXT_HANDLE = '批量连线（拖到目标节点或端口）';
</script>

{#if view.visible && view.point}
  <div class="fl-batch-connect" data-fl-batch-connect>
    {#if view.preview}
      <svg class="fl-batch-connect-lines" aria-hidden="true">
        <path
          class="fl-batch-connect-preview"
          data-fl-batch-connect-preview
          data-fl-batch-connect-valid={view.preview.valid}
          d={view.preview.d}
          vector-effect="non-scaling-stroke"
        />
      </svg>
    {/if}
    <button
      type="button"
      class="fl-batch-connect-handle"
      data-fl-batch-connect-handle
      aria-label={TEXT_HANDLE}
      title={TEXT_HANDLE}
      style:left="{view.point.x}px"
      style:top="{view.point.y}px"
      style:transform="translate(-50%, -50%) scale({view.inverseScale})"
      onpointerdown={(event) => view.start(event, event.currentTarget as HTMLElement)}
      onpointermove={view.move}
      onpointerup={(event) => view.end(event, event.currentTarget as HTMLElement)}
      onpointercancel={(event) => view.cancel(event, event.currentTarget as HTMLElement)}
    >
      <span class="fl-batch-connect-grip" aria-hidden="true"></span>
    </button>
  </div>
{/if}

<style>
  /* 世界坐标层铺满（.fl-world 变换容器内）：空白穿透，仅柄按钮取命中。 */
  .fl-batch-connect {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .fl-batch-connect-lines {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }
  /* 拖动预览（连向指针；valid=几何面就绪绿，非法红——终判在松手帧）。 */
  .fl-batch-connect-preview {
    fill: none;
    stroke: var(--fl-link-valid, #16a34a);
    stroke-width: 2;
    stroke-dasharray: 6 4;
  }
  .fl-batch-connect-preview[data-fl-batch-connect-valid='false'] {
    stroke: var(--fl-link-invalid, #dc2626);
  }
  /* 连接柄：选区包围盒右边中点的圆形按钮；视觉经 1/scale 反补保持屏幕恒定
   * （inline transform），token 走 --fl-connect-handle(-bg)（宿主可覆写）。 */
  .fl-batch-connect-handle {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    padding: 0;
    border: 1px solid var(--fl-connect-handle, #16a34a);
    border-radius: 50%;
    background: var(--fl-connect-handle-bg, #ffffff);
    box-shadow: 0 1px 2px rgb(15 23 42 / 18%);
    color: var(--fl-connect-handle, #16a34a);
    cursor: crosshair;
    pointer-events: auto;
    touch-action: none;
    user-select: none;
  }
  /* 抓握纹（纯装饰，读屏跳过）：竖短条。 */
  .fl-batch-connect-grip {
    width: 2px;
    height: 6px;
    border-radius: 1px;
    background: currentcolor;
    opacity: 0.65;
  }
</style>
