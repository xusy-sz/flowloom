<script lang="ts">
  /** GapHandles 间距手柄卫星（票 07）——与 SelectionToolbox 并列的宿主挂载件：
   * 选中 ≥2 个普通节点时，在轴序相邻间隙出可拖拽手柄（同排/同列判据与几何见
   * gap-handles-geometry）。拖动一段间隙=该段目标 gap、后续节点按序整体推移；
   * **预览帧只写视图不落快照**（controller.previewNodePositions），松手/取消恰
   * 收一张（commitNodePositions）——一次手势一张快照。双击手柄均分该轴：直接
   * 调 controller.distributeSelection（与分布命令同一份数学，票 07 同源红线）。
   * 手柄不改变选区、不进吸附、不抢画布手势：根走 satelliteIsolation 自吞冒泡，
   * 指针处理器自吞；根 pointer-events:none、仅手柄按钮 auto（空白处事件穿透）。
   * 坐标域=画布容器左上原点（SelectionToolbox 同契约）；显隐=有手柄+四机手势
   * idle+非只读（只读只拦本卫星的用户手势；程序化写面照旧放行）。
   * 可访问性：手柄是带 aria-label/title 的原生 button（无焦点陷阱；v1 不要求
   * 键盘拖拽，按 Enter/Space 无副作用）。v1 只处理普通节点：保留型/组内成员不
   * 参与（见几何模块头注）。 */
  import { satelliteIsolation } from './satellite';
  import type { CanvasController } from './controller';
  import type { CanvasNode } from '../kernel/index';
  import { dragGapSegment, orderedAxisNodes } from '../kernel/index';
  import {
    gapHandleNodes,
    gapHandles,
    type GapAxis,
    type GapHandleView,
  } from './gap-handles-geometry';

  let { controller }: { controller: CanvasController } = $props();

  // 初值捕获是有意的：controller 是外部可变状态（卫星件模式同 SelectionToolbox）
  // svelte-ignore state_referenced_locally
  let graph = $state(controller.getState());
  // svelte-ignore state_referenced_locally
  let viewport = $state(controller.getViewport());
  // svelte-ignore state_referenced_locally
  let selection = $state(controller.getSelectionState());
  // svelte-ignore state_referenced_locally
  let link = $state(controller.getLinkState());
  // svelte-ignore state_referenced_locally
  let reroute = $state(controller.getRerouteState());
  // svelte-ignore state_referenced_locally
  let readOnly = $state(controller.isReadOnly());

  $effect(() => {
    const off = controller.subscribe(() => {
      graph = controller.getState();
      viewport = controller.getViewport();
      selection = controller.getSelectionState();
      link = controller.getLinkState();
      reroute = controller.getRerouteState();
      readOnly = controller.isReadOnly();
    });
    return off;
  });

  /** 在途拖动快照（手势起捕获轴序/起点/缩放——逐帧从原始位算，不回读漂移）。 */
  interface GapDrag {
    axis: GapAxis;
    segment: number;
    startX: number;
    startY: number;
    startGap: number;
    scale: number;
    ordered: CanvasNode[];
  }
  let drag: GapDrag | undefined;

  const selectedNodes = $derived(graph.nodes.filter((n) => selection.selected.has(n.id)));
  const ordinary = $derived(gapHandleNodes(selectedNodes, graph.groups));
  const source = $derived({ registry: controller.registry, subgraphs: graph.subgraphs });
  const handles = $derived(gapHandles(source, ordinary, viewport));

  /** 显隐：有可显示的间隙段 + 图手势全 idle（拖动中控件让位）+ 非只读。 */
  const visible = $derived(
    handles.length > 0 &&
      selection.gesture.kind === 'idle' &&
      link.gesture.kind === 'idle' &&
      reroute.gesture.kind === 'idle' &&
      !readOnly,
  );

  /** 手柄按压起拖：捕获指针（jsdom/失效指针容错跳过——Minimap 同法）。 */
  function onPointerDown(view: GapHandleView, event: PointerEvent): void {
    if (event.button !== 0) return;
    event.stopPropagation();
    drag = {
      axis: view.axis,
      segment: view.segment,
      startX: event.clientX,
      startY: event.clientY,
      startGap: view.gap,
      scale: controller.getViewport().scale,
      ordered: orderedAxisNodes(ordinary, view.axis),
    };
    try {
      (event.currentTarget as HTMLElement | null)?.setPointerCapture(event.pointerId);
    } catch {
      /* 环境无指针捕获（jsdom）/指针失效：事件按冒泡到达即可 */
    }
  }

  /** 拖动帧：目标 gap 截到 ≥0，后缀整段推移走内核同一份间距几何；不落快照。 */
  function onPointerMove(event: PointerEvent): void {
    if (drag === undefined) return;
    event.stopPropagation();
    const delta =
      drag.axis === 'horizontal'
        ? (event.clientX - drag.startX) / drag.scale
        : (event.clientY - drag.startY) / drag.scale;
    const gap = Math.max(0, drag.startGap + delta);
    const targets = dragGapSegment(source, drag.ordered, drag.axis, {
      segment: drag.segment,
      gap,
    });
    controller.previewNodePositions(targets);
  }

  /** 松手/取消：清在途快照，恰一次收口（无预览位移时 commit=false 零快照）。 */
  function endDrag(event: PointerEvent): void {
    if (drag === undefined) return;
    event.stopPropagation();
    drag = undefined;
    controller.commitNodePositions();
    try {
      (event.currentTarget as HTMLElement | null)?.releasePointerCapture(event.pointerId);
    } catch {
      /* 无捕获环境/指针已失效 */
    }
  }

  /** 双击均分：与分布命令同源（选区不变；不足三节点时 kernel no-op）。 */
  function equalize(view: GapHandleView): void {
    controller.distributeSelection(view.axis);
  }

  /** 手柄文案（轴义+两种手势提示——aria 与 title 同源）。 */
  function labelOf(view: GapHandleView): string {
    const axis = view.axis === 'horizontal' ? '水平' : '垂直';
    return `${axis}间距手柄（拖动调整，双击均分）`;
  }
</script>

{#if visible}
  <!-- 隔离属性=吞冒泡（手柄事件不落画布手势——spread 接线，编译器/linter 静态
       不可见）；根铺满容器但 pointer-events:none，仅按钮 auto（空白穿透） -->
  <div class="fl-gap-handles" data-fl-gap-handles data-fl-satellite {...satelliteIsolation}>
    {#each handles as view (view.key)}
      <button
        type="button"
        class="fl-gap-handle"
        class:fl-gap-handle-vertical={view.axis === 'vertical'}
        data-fl-gap-handle={view.key}
        data-fl-gap-axis={view.axis}
        data-fl-gap-segment={view.segment}
        aria-label={labelOf(view)}
        title={labelOf(view)}
        style:left="{view.x}px"
        style:top="{view.y}px"
        onpointerdown={(event) => onPointerDown(view, event)}
        onpointermove={onPointerMove}
        onpointerup={endDrag}
        onpointercancel={endDrag}
        ondblclick={(event) => {
          event.stopPropagation();
          equalize(view);
        }}
      >
        <span class="fl-gap-handle-grip" aria-hidden="true"></span>
      </button>
    {/each}
  </div>
{/if}

<style>
  /* 根无壳铺满（宿主 overlay 对齐画布几何）；pointer-events:none=画布手势穿透，
   * 仅手柄按钮 auto 取命中。 */
  .fl-gap-handles {
    position: absolute;
    inset: 0;
    z-index: var(--fl-panel-z, 10);
    pointer-events: none;
  }
  /* 手柄=间隙中点的圆形按钮；token 走 --fl-gap-handle-*（宿主可覆写）。 */
  .fl-gap-handle {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    padding: 0;
    border: 1px solid var(--fl-gap-handle, #64748b);
    border-radius: 50%;
    background: var(--fl-gap-handle-bg, #ffffff);
    box-shadow: 0 1px 2px rgb(15 23 42 / 18%);
    color: var(--fl-gap-handle, #64748b);
    transform: translate(-50%, -50%);
    cursor: col-resize;
    pointer-events: auto;
    touch-action: none;
    user-select: none;
  }
  .fl-gap-handle-vertical {
    cursor: row-resize;
  }
  /* 抓握纹：水平段竖短条、垂直段横短条（纯装饰，读屏跳过）。 */
  .fl-gap-handle-grip {
    width: 2px;
    height: 6px;
    border-radius: 1px;
    background: currentcolor;
    opacity: 0.65;
  }
  .fl-gap-handle-vertical .fl-gap-handle-grip {
    width: 6px;
    height: 2px;
  }
</style>
