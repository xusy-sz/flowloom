<script lang="ts">
  /** HistoryTimeline 历史时间线（票 05，spec §4.7）——卫星组件（票 02 模式）：倒序
   * 列出 getHistory 只读条目、当前行高亮、点击 jumpToHistory 跳档；可选撤销/重做
   * 按钮（undoRedo，缺省关）。纯呈现面：只吃 controller 公共 API——条目不含图快照、
   * 不合成画布事件（satelliteIsolation 吞冒泡）；文案走 labels 覆写（缺省中文）。
   * 行序倒排只影响呈现：data-fl-history-row 仍带快照栈原索引，点击直传
   * jumpToHistory（与连续 undo/redo 同一指针）。 */
  import type { CanvasController } from './controller';
  import type { HistoryEntry } from './history-actions';
  import { resolveHistoryTimelineLabels, type HistoryTimelineLabels } from './history-labels';
  import { satelliteIsolation } from './satellite';

  let {
    controller,
    labels,
    undoRedo = false,
  }: {
    controller: CanvasController;
    /** 文案覆写（缺省中文——见 history-labels 词表）。 */
    labels?: HistoryTimelineLabels;
    /** 可选撤销/重做按钮（缺省 false——只挂时间线时零额外控件）。 */
    undoRedo?: boolean;
  } = $props();

  const text = $derived(resolveHistoryTimelineLabels(labels));

  // 初值捕获是有意的：controller 是外部可变状态（卫星件模式同 CanvasView）
  // svelte-ignore state_referenced_locally
  let history = $state<readonly HistoryEntry[]>(controller.getHistory());
  // svelte-ignore state_referenced_locally
  let canUndo = $state(controller.canUndo());
  // svelte-ignore state_referenced_locally
  let canRedo = $state(controller.canRedo());

  $effect(() => {
    const off = controller.subscribe(() => {
      history = controller.getHistory();
      canUndo = controller.canUndo();
      canRedo = controller.canRedo();
    });
    return off;
  });

  /** 倒序行（最新在上）；索引仍指快照栈原序——点击直接传回 jumpToHistory。 */
  const rows = $derived([...history].reverse());
</script>

<!-- 隔离属性=吞冒泡（点击不落画布手势——spread 接线，编译器/linter 静态不可见） -->
<div class="fl-history" data-fl-history data-fl-satellite="" {...satelliteIsolation}>
  {#if undoRedo}
    <div class="fl-history-controls">
      <button
        type="button"
        class="fl-history-btn"
        data-fl-history-undo
        aria-label={text.undo}
        title={text.undo}
        disabled={!canUndo}
        onclick={() => controller.undo()}
      >
        {text.undo}
      </button>
      <button
        type="button"
        class="fl-history-btn"
        data-fl-history-redo
        aria-label={text.redo}
        title={text.redo}
        disabled={!canRedo}
        onclick={() => controller.redo()}
      >
        {text.redo}
      </button>
    </div>
  {/if}
  <ul class="fl-history-list" role="list" aria-label={text.list}>
    {#each rows as row (row.index)}
      <li class="fl-history-item" role="listitem">
        <button
          type="button"
          class="fl-history-row"
          data-fl-history-row={row.index}
          data-fl-history-current={row.current ? '' : undefined}
          aria-current={row.current ? 'true' : undefined}
          onclick={() => controller.jumpToHistory(row.index)}
        >
          {text.change(row.label)}
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  /* 无容器定位：挂载位归宿主（Minimap 先例）；token 全部「宿主可定制+缺省」形态。 */
  .fl-history {
    display: flex;
    flex-direction: column;
    min-width: 160px;
    max-height: 260px;
    overflow: hidden auto;
    border: 1px solid var(--fl-history-border, #e2e8f0);
    border-radius: var(--fl-panel-radius, 6px);
    background: var(--fl-history-bg, #ffffff);
    font: var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;
    color: var(--fl-history-fg, #334155);
    color-scheme: var(--fl-color-scheme, light);
  }
  .fl-history-controls {
    display: flex;
    gap: var(--fl-panel-space-xs, 4px);
    padding: var(--fl-panel-space-xs, 4px);
    border-bottom: 1px solid var(--fl-history-border, #e2e8f0);
  }
  .fl-history-btn,
  .fl-history-row {
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .fl-history-btn {
    flex: 1;
    padding: var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);
    border: 1px solid var(--fl-history-border, #e2e8f0);
    border-radius: var(--fl-panel-radius, 6px);
  }
  .fl-history-btn:disabled {
    cursor: default;
    opacity: 0.45;
  }
  .fl-history-btn:not(:disabled):hover {
    background: color-mix(in srgb, var(--fl-history-current, #2563eb) 10%, transparent);
  }
  .fl-history-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .fl-history-item {
    display: block;
  }
  .fl-history-row {
    display: block;
    width: 100%;
    padding: var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);
    border-left: 3px solid transparent;
    text-align: left;
    white-space: nowrap;
  }
  .fl-history-row:hover {
    background: color-mix(in srgb, var(--fl-history-current, #2563eb) 8%, transparent);
  }
  .fl-history-row[data-fl-history-current] {
    border-left-color: var(--fl-history-current, #2563eb);
    color: var(--fl-history-current, #2563eb);
    font-weight: 600;
  }
</style>
