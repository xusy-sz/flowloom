<script lang="ts">
  /** 组框渲染层（票 01 自 CanvasView 抽出——渲染层位独立件先例 CanvasNodes/
   * CanvasLinks）：DOM 基线逐字不变（class/data-fl-group/内联几何/样式随迁），仅取数
   * 面收窄为 groups+selected，宿主与控制器零感知。层级仍由父层插入点钉死（边/节点
   * 之下）；命中判定在内核坐标面，DOM 面不吞事件（票 09 口径）。
   * 票 10 增折叠卡片与折叠钮：折叠组=固定卡片盒（几何已由内核压好——渲染不另算），
   * 盒内显示成员数与展开箭头；折叠钮在组框悬浮或任一成员选中时出现在左上角
   * （aria-expanded 同步），仅按钮自身吃指针（pointer-events:auto+stopPropagation
   * ——画布手势/命中不被偷），只读姿态不渲染。双击组头同义走 CanvasView 双击面
   * （placement.svelte.ts hitTestGroupHeader），不在此重复接线。 */
  import type { CanvasGroup } from '../kernel/index';
  import type { CanvasController } from './controller';
  import { groupSelectedOf } from './canvas-surface';

  let {
    groups,
    selected,
    controller,
    hoveredGroupId,
    readOnly = false,
  }: {
    groups: readonly CanvasGroup[];
    selected: ReadonlySet<string>;
    /** 折叠命令入口（票 10）：按钮点击=toggleGroupCollapsed（恰一张快照）。 */
    controller: CanvasController;
    /** 悬浮组 id（票 10 接线层 group-hover.svelte.ts 命中派生）：决定折叠钮显现。 */
    hoveredGroupId?: string;
    /** 只读姿态（票 14）：折叠钮不渲染（双击组头由门面 false 拦截）。 */
    readOnly?: boolean;
  } = $props();

  /** 按钮自身事件自吞（票 10）：指针事件不冒泡到画布根——不点选/不起拖/不开快照。 */
  function swallow(e: Event): void {
    e.stopPropagation();
  }

  /** 折叠钮点击=分组 toggle（票 10）；stopPropagation 防 click 冒泡进双击/菜单旁挂。 */
  function toggle(groupId: string, e: MouseEvent): void {
    e.stopPropagation();
    controller.toggleGroupCollapsed(groupId);
  }
</script>

{#each groups as group (group.id)}
  {@const collapsed = group.collapsed === true}
  {@const selectedMembers = groupSelectedOf(group.memberIds, selected)}
  {@const showToggle = !readOnly && (selectedMembers || hoveredGroupId === group.id)}
  <!-- 组框（票 09）：层级在边/节点之下；命中判定在内核坐标面，DOM 不吞事件。
       票 10：折叠态=固定卡片盒（内核几何），显示成员数+展开箭头。 -->
  <div
    class="fl-group"
    class:fl-group-selected={selectedMembers}
    class:fl-group-collapsed={collapsed}
    data-fl-group={group.id}
    data-fl-group-collapsed={collapsed ? 'true' : undefined}
    style:left="{group.x}px"
    style:top="{group.y}px"
    style:width="{group.width}px"
    style:height="{group.height}px"
  >
    {#if collapsed}
      <span class="fl-group-count" data-fl-group-member-count>
        {group.memberIds.length} 个成员
      </span>
      <span class="fl-group-arrow" aria-hidden="true">▸</span>
    {/if}
    {#if showToggle}
      <button
        type="button"
        class="fl-group-toggle"
        data-fl-group-toggle
        aria-expanded={collapsed ? 'false' : 'true'}
        aria-label={collapsed ? '展开分组' : '折叠分组'}
        onpointerdown={swallow}
        onpointerup={swallow}
        onclick={(e) => toggle(group.id, e)}
        ondblclick={swallow}
      >
        <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
      </button>
    {/if}
  </div>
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
  /* 折叠卡片（票 10）：固定盒的文件夹观感；色走 token（表由集成阶段维护，
   * 本票只带 fallback）。 */
  .fl-group.fl-group-collapsed {
    background: var(--fl-group-collapse-bg, #eef2f7);
    color: var(--fl-group-collapse-fg, #334155);
  }
  .fl-group-count {
    position: absolute;
    top: 50%;
    left: 32px;
    font: var(--fl-node-font-size, 13px)/1.4 system-ui, sans-serif;
    transform: translateY(-50%);
  }
  .fl-group-arrow {
    position: absolute;
    top: 50%;
    right: 10px;
    transform: translateY(-50%);
  }
  /* 折叠钮（票 10）：组框悬浮/成员选中时显现；按钮是唯一吃指针的 DOM 件
   * （自身事件 stopPropagation——不偷画布手势）。 */
  .fl-group-toggle {
    position: absolute;
    top: 4px;
    left: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 1px solid var(--fl-group-border, #c6d0dd);
    border-radius: 4px;
    background: var(--fl-group-collapse-bg, #ffffff);
    color: var(--fl-group-collapse-fg, #334155);
    font: 12px/1 system-ui, sans-serif;
    cursor: pointer;
    pointer-events: auto;
  }
</style>
