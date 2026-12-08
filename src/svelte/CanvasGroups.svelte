<script lang="ts">
  /** 组框渲染层（票 01 自 CanvasView 抽出——渲染层位独立件先例 CanvasNodes/
   * CanvasLinks）：DOM 基线逐字不变（class/data-fl-group/内联几何/样式随迁），仅取数
   * 面收窄为 groups+selected，宿主与控制器零感知。层级仍由父层插入点钉死（边/节点
   * 之下）；命中判定在内核坐标面，DOM 面不吞事件（票 09 口径）。
   * 票 10 增折叠卡片与折叠钮：折叠组=固定卡片盒（几何已由内核压好——渲染不另算），
   * 盒内显示成员数与展开箭头；折叠钮在组框悬浮或任一成员选中时出现在左上角
   * （aria-expanded 同步），仅按钮自身吃指针（pointer-events:auto+stopPropagation
   * ——画布手势/命中不被偷），只读姿态不渲染。双击组头同义走 CanvasView 双击面
   * （placement.svelte.ts hitTestGroupHeader），不在此重复接线。
   *
   * 票 12 增八向缩放手柄：选中组（全体成员选中）且未折叠/非只读时出现；拖动只写
   * 本地预览框（组图坐标不落、零快照），松手一次 controller.resizeGroup 提交框+
   * 成员结算（恰一张快照——undo 同时回尺寸与归属）。缩放吸附复用票 08 候选场/参考
   * 线，但只对**被拖动的边/角**取边锚（align='edges'，不对中心），SnapOptions.resize
   * 关档即整段跳过。折叠组禁用缩放（手柄不渲染，门面亦拒）。 */
  import { onDestroy } from 'svelte';
  import type {
    Bounds,
    CanvasGroup,
    CanvasViewport,
    Size,
    SnapGuide,
  } from '../kernel/index';
  import type { CanvasController } from './controller';
  import { groupSelectedOf } from './canvas-surface';
  import { capturePointer, releasePointer } from './pointer-capture';
  import SnapGuides from './SnapGuides.svelte';
  import {
    GROUP_RESIZE_HANDLES,
    boundsRect,
    groupBounds,
    resizeBounds,
    snapResizeBounds,
    type GroupResizeHandle,
  } from './group-resize-gesture';

  let {
    groups,
    selected,
    controller,
    hoveredGroupId,
    readOnly = false,
    viewport,
    viewSize,
  }: {
    groups: readonly CanvasGroup[];
    selected: ReadonlySet<string>;
    /** 折叠/缩放命令入口（票 10/12）：一次手势恰一张快照。 */
    controller: CanvasController;
    /** 悬浮组 id（票 10 接线层 group-hover.svelte.ts 命中派生）：决定折叠钮显现。 */
    hoveredGroupId?: string;
    /** 只读姿态（票 14）：折叠钮/缩放手柄不渲染（门面亦拦折叠）。 */
    readOnly?: boolean;
    /** 当前视口（票 12）：缩放位移折算与参考线随动。 */
    viewport: CanvasViewport;
    /** 视口尺寸（票 12）：参考线按可视范围裁长（未发布退化零长线）。 */
    viewSize: Size | undefined;
  } = $props();

  /** 缩放手势在途态（票 12）：起框/起点/指针起点全在本地，图面零写入。 */
  interface ResizeDrag {
    groupId: string;
    handle: GroupResizeHandle;
    memberIds: ReadonlySet<string>;
    start: Bounds;
    current: Bounds;
    originX: number;
    originY: number;
    scale: number;
  }

  let drag = $state<ResizeDrag | null>(null);
  let guides = $state<readonly SnapGuide[]>([]);

  /** 手柄方位文案（aria-label 与 title 同源）。 */
  const HANDLE_LABELS: Record<GroupResizeHandle, string> = {
    nw: '左上角',
    n: '上边',
    ne: '右上角',
    e: '右边',
    se: '右下角',
    s: '下边',
    sw: '左下角',
    w: '左边',
  };

  /** 手柄定位/光标（内联——动态类名走 CSS 会被 Svelte 作用域裁剪误判未用）。 */
  const HANDLE_STYLES: Record<GroupResizeHandle, string> = {
    nw: 'left:-4px;top:-4px;cursor:nwse-resize',
    n: 'left:50%;top:-4px;transform:translateX(-50%);cursor:ns-resize',
    ne: 'right:-4px;top:-4px;cursor:nesw-resize',
    e: 'right:-4px;top:50%;transform:translateY(-50%);cursor:ew-resize',
    se: 'right:-4px;bottom:-4px;cursor:nwse-resize',
    s: 'left:50%;bottom:-4px;transform:translateX(-50%);cursor:ns-resize',
    sw: 'left:-4px;bottom:-4px;cursor:nesw-resize',
    w: 'left:-4px;top:50%;transform:translateY(-50%);cursor:ew-resize',
  };

  /** 按钮自身事件自吞（票 10）：指针事件不冒泡到画布根——不点选/不起拖/不开快照。 */
  function swallow(e: Event): void {
    e.stopPropagation();
  }

  /** 折叠钮点击=分组 toggle（票 10）；stopPropagation 防 click 冒泡进双击/菜单旁挂。 */
  function toggle(groupId: string, e: MouseEvent): void {
    e.stopPropagation();
    controller.toggleGroupCollapsed(groupId);
  }

  /** 手柄按下起拖（票 12）：只记起点/起框，图与快照都不动；捕获失败环境靠冒泡。 */
  function startResize(group: CanvasGroup, handle: GroupResizeHandle, event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (readOnly || group.collapsed === true || event.button !== 0) return;
    const start = groupBounds(group);
    drag = {
      groupId: group.id,
      handle,
      memberIds: new Set(group.memberIds),
      start,
      current: start,
      originX: event.clientX,
      originY: event.clientY,
      scale: controller.getViewport().scale || 1,
    };
    guides = [];
    capturePointer((event.currentTarget as HTMLElement | null) ?? undefined, event.pointerId);
  }

  /** 拖动帧（票 12）：屏幕位移折图→新框→仅边吸附；只写预览/参考线，零图零快照。
   * Alt（spec §4.2 复核 P0）：按住 Alt 临时关吸附——预览框精确跟手、零参考线，
   * 与节点拖动同一语义（松开后下一帧恢复吸附）。 */
  function moveResize(event: PointerEvent): void {
    const current = drag;
    if (current === null) return;
    event.preventDefault();
    event.stopPropagation();
    const dx = (event.clientX - current.originX) / current.scale;
    const dy = (event.clientY - current.originY) / current.scale;
    const raw = resizeBounds(current.start, current.handle, dx, dy);
    const arena = event.altKey ? undefined : controller.snapArena(current.memberIds);
    const snapped = snapResizeBounds(arena, raw, current.handle, current.scale);
    drag = { ...current, current: snapped.bounds };
    guides = snapped.guides;
  }

  /** 松手/取消（票 12）：up 才提交（框+成员籍一张快照）；cancel 丢弃预览零写。 */
  function finishResize(event: PointerEvent, commit: boolean): void {
    const current = drag;
    if (current === null) return;
    event.stopPropagation();
    drag = null;
    guides = [];
    releasePointer((event.currentTarget as HTMLElement | null) ?? undefined, event.pointerId);
    if (commit) controller.resizeGroup(current.groupId, current.current);
  }

  onDestroy(() => {
    drag = null;
    guides = [];
  });
</script>

{#each groups as group (group.id)}
  {@const collapsed = group.collapsed === true}
  {@const selectedMembers = groupSelectedOf(group.memberIds, selected)}
  {@const showToggle = !readOnly && (selectedMembers || hoveredGroupId === group.id)}
  {@const resizable = !readOnly && !collapsed && selectedMembers}
  {@const frame = drag !== null && drag.groupId === group.id ? boundsRect(drag.current) : group}
  <!-- 组框（票 09）：层级在边/节点之下；命中判定在内核坐标面，DOM 不吞事件。
       票 10：折叠态=固定卡片盒（内核几何），显示成员数+展开箭头。 -->
  <div
    class="fl-group"
    class:fl-group-selected={selectedMembers}
    class:fl-group-collapsed={collapsed}
    data-fl-group={group.id}
    data-fl-group-collapsed={collapsed ? 'true' : undefined}
    style:left="{frame.x}px"
    style:top="{frame.y}px"
    style:width="{frame.width}px"
    style:height="{frame.height}px"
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
    {#if resizable}
      {#each GROUP_RESIZE_HANDLES as handle (handle)}
        <button
          type="button"
          class="fl-group-resize"
          data-fl-group-resize={handle}
          aria-label={`缩放分组：${HANDLE_LABELS[handle]}`}
          title={`缩放分组：${HANDLE_LABELS[handle]}`}
          style={HANDLE_STYLES[handle]}
          onpointerdown={(event) => startResize(group, handle, event)}
          onpointermove={moveResize}
          onpointerup={(event) => finishResize(event, true)}
          onpointercancel={(event) => finishResize(event, false)}
          onclick={swallow}
          ondblclick={swallow}
        ></button>
      {/each}
    {/if}
  </div>
{/each}

<!-- 缩放参考线（票 12）：复用票 08 渲染层；拖动帧由本地状态驱动，手势结束即空。 -->
<SnapGuides {guides} {viewport} {viewSize} />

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
  /* 缩放手柄（票 12）：八向小方块，定位/光标走内联（动态方位），色走 token
   * （--fl-group-resize-bg/-border 表由集成阶段维护，本票只带 fallback）。 */
  .fl-group-resize {
    position: absolute;
    box-sizing: border-box;
    width: 8px;
    height: 8px;
    padding: 0;
    border: 1px solid var(--fl-group-resize-border, #64748b);
    border-radius: 2px;
    background: var(--fl-group-resize-bg, #ffffff);
    pointer-events: auto;
  }
</style>
