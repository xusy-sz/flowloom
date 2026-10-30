<script>
  /** 内容型节点演示组件（票 20 压力页）：全量/中间档挂载时画缩略卡（多元素=低配档
   * 省下的 DOM 量）；`lod` 透传（'full'|'mid'）只作读数展示。样式宿主自决。 */
  let { id, width, height, lod } = $props();
</script>

<div class="lod-demo-content" data-demo-content={id} data-demo-lod={lod}>
  <div class="lod-demo-thumb" style:height="{Math.max(0, height - 22)}px"></div>
  <span class="lod-demo-caption">{id} · {Math.round(width)}×{Math.round(height)} · {lod}</span>
</div>

<style>
  .lod-demo-content {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    background: #f8fafc;
  }
  .lod-demo-thumb {
    flex: 1;
    min-height: 0;
    background:
      linear-gradient(135deg, rgb(37 99 235 / 12%), transparent 60%),
      repeating-linear-gradient(45deg, #e2e8f0 0 6px, #f1f5f9 6px 12px);
  }
  .lod-demo-caption {
    padding: 1px 6px;
    overflow: hidden;
    font:
      10px/1.6 ui-monospace,
      monospace;
    color: #64748b;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
