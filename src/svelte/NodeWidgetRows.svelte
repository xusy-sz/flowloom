<script lang="ts">
  /** widget 行块内部件（票 21；票 20 自 CanvasNodes 抽出守 400 行红线）：隔离
   * 包裹层（satelliteIsolation 机制复用 + data-fl-widget 标记分名；平移态让位
   * 不吞——画布起平移）+ 内建/自定义控件。只在全量档渲染（19 §3）。 */
  import { WIDGET_BLOCK_TAIL, widgetRowHeight, type WidgetDef } from '../kernel/index';
  import { satelliteIsolation } from './satellite';
  import WidgetControl from './WidgetControl.svelte';
  import type { WidgetComponent } from './widgets';

  let {
    widgets,
    data,
    components = {},
    readOnly = false,
    panYield = false,
    onChange,
  }: {
    widgets: readonly WidgetDef[];
    /** 节点 data 袋（控件值读取面；提交走 onChange 命令式回写）。 */
    data: Record<string, unknown>;
    /** 自定义 widget 注册位（kind→组件）。 */
    components?: Record<string, WidgetComponent>;
    /** 只读姿态（票 14）：控件 disabled、值可见。 */
    readOnly?: boolean;
    /** 平移态让位（票 21 R1）：true=不吞 pointer（画布起平移）。 */
    panYield?: boolean;
    onChange(name: string, value: unknown): void;
  } = $props();

  /** 隔离展开面：平移态让位（不吞），常态全吞。 */
  const isolation = $derived(panYield ? {} : satelliteIsolation);
</script>

<div class="fl-node-widgets" style:padding-bottom="{WIDGET_BLOCK_TAIL}px">
  {#each widgets as w (w.name)}
    <!-- 隔离包裹层：七事件自吞（satelliteIsolation 机制复用；平移态让位不吞）
         +data-fl-widget 标记分名（画布侧 wheel 让位判定兼查此标记——双保险；
         值=参数名，与 PropertiesPanel 行标记同形） -->
    <div
      class="fl-node-widget"
      data-fl-widget={w.name}
      {...isolation}
      style:height="{widgetRowHeight(w)}px"
    >
      <span class="fl-node-widget-label">{w.label ?? w.name}</span>
      <span class="fl-node-widget-field">
        <WidgetControl
          value={data[w.name]}
          def={w}
          {components}
          onCommit={(value) => onChange(w.name, value)}
          {readOnly}
        />
      </span>
    </div>
  {/each}
</div>

<style>
  .fl-node-widgets {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .fl-node-widget {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px;
    flex: none;
  }
  .fl-node-widget-label {
    flex: none;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--fl-fg-muted, #64748b);
    font-size: 12px;
  }
  .fl-node-widget-field {
    flex: 1;
    min-width: 0;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: flex-end;
  }
</style>
