<script lang="ts">
  /** 组框渲染层（票 01 自 CanvasView 抽出——渲染层位独立件先例 CanvasNodes/
   * CanvasLinks）：DOM 逐字不变（class/data-fl-group/内联几何/样式随迁），仅取数
   * 面收窄为 groups+selected，宿主与控制器零感知。层级仍由父层插入点钉死（边/节点
   * 之下）；命中判定在内核坐标面，DOM 面不吞事件（票 09 口径）。 */
  import type { CanvasGroup } from '../kernel/index';
  import { groupSelectedOf } from './canvas-surface';

  let {
    groups,
    selected,
  }: { groups: readonly CanvasGroup[]; selected: ReadonlySet<string> } = $props();
</script>

{#each groups as group (group.id)}
  <!-- 组框（票 09）：层级在边/节点之下；命中判定在内核坐标面，DOM 不吞事件 -->
  <div
    class="fl-group"
    class:fl-group-selected={groupSelectedOf(group.memberIds, selected)}
    data-fl-group={group.id}
    style:left="{group.x}px"
    style:top="{group.y}px"
    style:width="{group.width}px"
    style:height="{group.height}px"
  ></div>
{/each}

<style>
  /* 帧族 border-box（票 18）：kernel 矩形是命中/端口锚定/包围盒的单一几何源，
   * 装饰（padding/border）必须含在 kernel width/height 内——DOM 盒=kernel 矩形。
   * 规则随组框渲染层迁入（票 01）；CanvasView 保留 :global 帧族规则供静态审计
   * （票 18 盒模型红线扫描面不扩——两处声明同值，非第二数值源）。 */
  .fl-group {
    box-sizing: border-box;
    position: absolute;
    border: 1px solid var(--fl-group-border, #c6d0dd);
    border-radius: 8px;
    background: var(--fl-group-bg, rgb(100 116 139 / 6%));
    /* 命中判定在内核坐标面（点组框=选成员走选区机），DOM 面不吞事件——卫星隔离不破 */
    pointer-events: none;
  }
  .fl-group.fl-group-selected {
    border-color: var(--fl-selection, #2563eb);
  }
</style>
