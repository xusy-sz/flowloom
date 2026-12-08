<script lang="ts">
  /** Minimap 缩略导航（票 12）——卫星组件第四件（票 02 模式）：共享同一 controller
   * 的缩略地图，渲染当前容器视图（getState——进子图随动换内容，零特判）：节点矩形
   * +组框+中心连线+当前视口矩形（minimap-model 投影：域=graphBounds ∪ 组框 ∪ 相机
   * 可视域，内容与镜头恒同框）。点击=把指针图点定心（跳转）、拖动=持续定心（跟随）
   * ——命令式视口写 controller.setViewport（票 01 公共面，镜头不入 undo），定心
   * 数学=kernel centerViewportOn；不进内核输入契约（卫星件不合成伪画布事件——无
   * 后门口径）。可开关=宿主控制挂载与否（库不供开关 UI）；无容器壳——定位归宿主
   * overlay；尺寸=width/height props（几何与投影同数值域单源）。
   *
   * 票 06：缺省渲染改为单张 Canvas 位图（renderMode='canvas'）——节点/组/边塌成
   * 一次 paint，DOM 只剩 canvas+overlay+统计三层；视口矩形保留 SVG overlay，平移
   * 缩放只更新矩形属性，图几何变化才重画底图（minimap-canvas 纯逻辑）。Canvas 2D
   * 不可用（jsdom/老环境）自动回退旧逐节点 SVG；显式 renderMode='svg' 恒走旧路。
   * stats=true 时悬浮显示按 typeId 的节点计数（label 取 controller.registry）。 */
  import type { CanvasController } from './controller';
  import { centerViewportOn } from '../kernel/index';
  import { satelliteIsolation } from './satellite';
  import { capturePointer as captureRootPointer } from './pointer-capture';
  import {
    MINIMAP_DEFAULT_HEIGHT,
    MINIMAP_DEFAULT_WIDTH,
    MINIMAP_FALLBACK_CANVAS,
    miniViewportRect,
    minimapModel,
    minimapStats,
    miniToGraph,
    type MinimapModel,
  } from './minimap-model';
  import {
    canRenderCanvas,
    minimapBaseKey,
    minimapBitmapMetrics,
    minimapCanvasColors,
    minimapDevicePixelRatio,
    paintMinimapBitmap,
  } from './minimap-canvas';
  import type { Size } from '../kernel/index';

  let {
    controller,
    viewportSize,
    width = MINIMAP_DEFAULT_WIDTH,
    height = MINIMAP_DEFAULT_HEIGHT,
    renderMode = 'canvas',
    stats = false,
  }: {
    controller: CanvasController;
    /** 画布容器像素尺寸读取器（票 45 起可选——缺省自量：读 CanvasView 挂载发布
     * 的 controller.viewSize 旁挂缓存，**显式传参恒覆盖**[票 12 必填形的向后兼容]；
     * 「传常量=视口矩形恒错」——读取器须真读画布元素）。读取器形态事件时取值恒
     * 新鲜，placement getter 先例同形。 */
    viewportSize?: () => Size;
    /** 缩略盒尺寸（px）：几何与投影共用的单一数值源（宿主定制经 props，非 CSS）。 */
    width?: number;
    height?: number;
    /** 渲染模式（票 06）：'canvas'=单张位图（缺省）；'svg'=旧逐节点 SVG。
     * 2D context 不可用时 canvas 档自动回退 SVG（不影响显式选择）。 */
    renderMode?: 'canvas' | 'svg';
    /** 悬浮类型统计（票 06，缺省关）：悬浮小地图时按 typeId 计数+总数；不悬浮不
     * 计算（$derived 守卫）。类型名取注册表 label，词表外回退 typeId。 */
    stats?: boolean;
  } = $props();

  // 用户可见文案集中常量（规约 §3.3）
  const TEXT_MINIMAP_LABEL = '小地图导航';

  // 初值捕获是有意的：controller 是外部可变状态（卫星件模式同 CanvasView）
  // svelte-ignore state_referenced_locally
  let graph = $state.raw(controller.getState());
  // svelte-ignore state_referenced_locally
  let viewport = $state.raw(controller.getViewport());
  // 缺省自量镜像（票 45）：CanvasView 发布的视图尺寸旁挂缓存——实例化初值现读
  // （发布在挂载前=首帧即对免闪）+槽自带订阅直写 $state（发布/订阅时序无关——
  // 订阅即现值校正）；显式读取器传入时不消费（镜像恒新零成本）；未发布走回退。
  // svelte-ignore state_referenced_locally
  let viewSize = $state(controller.viewSize.get());
  let hovered = $state(false);
  let canvasEl: HTMLCanvasElement | undefined = $state();
  /** Canvas 实测失败（探测通过但真实 getContext 返回 null 的兜底）：翻真即回退 SVG。 */
  let canvasFailed = $state(false);

  /** 渲染档判定（票 06）：显式 svg 恒旧路；canvas 档探测 2D 上下文（canRenderCanvas
   * 先看接口构造器——jsdom 无实现即短路，不刷 "Not implemented" 噪声）。 */
  const useCanvas = $derived(renderMode !== 'svg' && !canvasFailed && canRenderCanvas());

  $effect(() => {
    const off = controller.subscribe(() => {
      graph = controller.getState();
      viewport = controller.getViewport();
    });
    return off;
  });

  $effect(() => controller.viewSize.subscribe(() => (viewSize = controller.viewSize.get())));

  /** 画布侧尺寸单读点：显式读取器恒覆盖；缺省=槽镜像；未发布=0×0 退化回退。 */
  const canvasSize = $derived(viewportSize?.() ?? viewSize ?? MINIMAP_FALLBACK_CANVAS);

  /** SVG 档实时投影（票 12 语义零变化）：节点/组/边/视口矩形随图与镜头重投影。 */
  const liveModel = $derived.by(() => {
    const source = { registry: controller.registry, subgraphs: graph.subgraphs };
    return minimapModel(source, graph, viewport, { canvas: canvasSize, box: { width, height } });
  });

  /** Canvas 档底图模型（票 06）：只在图/盒/画布尺寸变化时重算——视口在依赖之外
   * （controller.getViewport() 非响应式读），平移缩放不触发底图重投影/重画。 */
  let baseModel = $state.raw(snapshotBase());

  function snapshotBase(): MinimapModel {
    const g = controller.getState();
    return minimapModel(
      { registry: controller.registry, subgraphs: g.subgraphs },
      g,
      controller.getViewport(),
      { canvas: canvasSize, box: { width, height } },
    );
  }

  $effect(() => {
    if (!useCanvas) return;
    const g = graph;
    const box = { width, height };
    const canvas = canvasSize;
    baseModel = minimapModel(
      { registry: controller.registry, subgraphs: g.subgraphs },
      g,
      controller.getViewport(),
      { canvas, box },
    );
  });

  /** 缩略渲染面：Canvas 档=底图冻结投影 + 实时视口矩形（overlay 单走）；SVG 档=
   * 旧实时投影 + 手势冻结（票 12 拖动零漂移语义原样）。 */
  let frozen: MinimapModel | undefined = $state(undefined);
  const model = $derived.by(() => {
    if (useCanvas) {
      return {
        ...baseModel,
        viewport: miniViewportRect(viewport, canvasSize, baseModel.projection),
      };
    }
    const base = frozen ?? liveModel;
    if (frozen === undefined) return base;
    return { ...base, viewport: miniViewportRect(viewport, canvasSize, frozen.projection) };
  });

  let root: HTMLDivElement | undefined = $state();
  let dragging = false;
  /** 已画底图 key（票 06）：同 key 跳过 paint——图不变/仅 overlay 变化零重画。 */
  let drawnKey: string | undefined;
  /** 已画画布实例（票 06）：canvas 元素重建（档位切换）后 key 失效须重画。 */
  let paintedCanvas: HTMLCanvasElement | undefined;

  /** 导航一步：指针缩略坐标→图坐标→定心（setViewport 视口域零快照）。 */
  function navigate(e: { clientX: number; clientY: number }): void {
    const rect = root?.getBoundingClientRect();
    const canvas = canvasSize;
    const point = miniToGraph(model.projection, {
      x: e.clientX - (rect?.left ?? 0),
      y: e.clientY - (rect?.top ?? 0),
    });
    controller.setViewport(
      centerViewportOn(controller.getViewport(), point, canvas.width, canvas.height),
    );
  }

  function onPointerDown(e: PointerEvent) {
    e.stopPropagation(); // 指针事件=导航交互本体，自吞归本处理器
    if (e.button !== 0) return; // 仅左键导航
    if (!useCanvas) frozen = model; // SVG 档手势冻结（Canvas 档底图本就冻结）
    dragging = true;
    capturePointer(e); // 拖出小地图仍持续导航
    navigate(e);
  }

  function onPointerMove(e: PointerEvent) {
    e.stopPropagation();
    if (dragging) navigate(e);
  }

  function endDrag(e: Event) {
    e.stopPropagation();
    if (!dragging) return;
    dragging = false;
    frozen = undefined; // SVG 档松手重投影（Canvas 档底图待图变化再重画）
  }

  /** 拖拽期间捕获指针（jsdom 无实现，容错跳过——共享 pointer-capture helper）。 */
  function capturePointer(e: PointerEvent) {
    captureRootPointer(root, e.pointerId);
  }

  /** 位图落笔（票 06）：DPR 尺寸/像素上限→取 context→key 去抖→一批 paint。 */
  $effect(() => {
    if (!useCanvas) return;
    const canvas = canvasEl;
    if (canvas === undefined) return;
    if (canvas !== paintedCanvas) {
      drawnKey = undefined; // 新画布=空位图：旧 key 不可复用
      paintedCanvas = canvas;
    }
    const metrics = minimapBitmapMetrics({ width, height }, minimapDevicePixelRatio());
    if (canvas.width !== metrics.width) canvas.width = metrics.width;
    if (canvas.height !== metrics.height) canvas.height = metrics.height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      canvasFailed = true; // 探测通过但真实画布不可用：回退 SVG
      return;
    }
    const key = minimapBaseKey(baseModel, { width, height }, metrics);
    if (key === drawnKey) return; // 底图复用：只留 overlay 更新
    paintMinimapBitmap(ctx, baseModel, metrics, minimapCanvasColors(root));
    drawnKey = key;
  });

  /** 悬浮统计（票 06）：stats 关或未悬浮时不调用聚合（不悬浮不计算）。 */
  const statsView = $derived(
    stats && hovered ? minimapStats(graph.nodes, controller.registry) : undefined,
  );
</script>

<!-- 事件处理器=隔离管道（吞冒泡）+导航交互，非通用交互语义——a11y 静态元素规则不适用；
     处理器经 spread 接线，编译器/linter 静态不可见（无告警面） -->
<!-- spread 先行、自有 pointer 处理器后写覆写（导航交互本体自吞归自身处理器） -->
<div
  bind:this={root}
  class="fl-minimap"
  data-fl-minimap
  data-fl-satellite=""
  role="img"
  aria-label={TEXT_MINIMAP_LABEL}
  style:width="{width}px"
  style:height="{height}px"
  {...satelliteIsolation}
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={endDrag}
  onpointercancel={endDrag}
  onpointerenter={() => (hovered = true)}
  onpointerleave={() => (hovered = false)}
>
  {#if useCanvas}
    <canvas
      bind:this={canvasEl}
      class="fl-minimap-canvas"
      data-fl-minimap-canvas
      aria-hidden="true"
      style:width="{width}px"
      style:height="{height}px"
    ></canvas>
  {/if}
  <svg
    class="fl-minimap-svg"
    class:fl-minimap-overlay={useCanvas}
    width={width}
    height={height}
    aria-hidden="true"
  >
    {#if !useCanvas}
      {#each model.groups as group (group.id)}
        <rect
          class="fl-minimap-group"
          data-fl-minimap-group={group.id}
          x={group.x}
          y={group.y}
          width={group.width}
          height={group.height}
        />
      {/each}
      {#each model.edges as edge (edge.id)}
        <line
          class="fl-minimap-edge"
          data-fl-minimap-edge={edge.id}
          x1={edge.x1}
          y1={edge.y1}
          x2={edge.x2}
          y2={edge.y2}
        />
      {/each}
      {#each model.nodes as node (node.id)}
        <rect
          class="fl-minimap-node"
          data-fl-minimap-node={node.id}
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
        />
      {/each}
    {/if}
    <rect
      class="fl-minimap-viewport"
      data-fl-minimap-viewport
      x={model.viewport.x}
      y={model.viewport.y}
      width={model.viewport.width}
      height={model.viewport.height}
    />
  </svg>
  {#if statsView}
    <div
      class="fl-minimap-stats"
      data-fl-minimap-stats
      aria-hidden="true"
      style:pointer-events="none"
    >
      <div class="fl-minimap-stats-total" data-fl-minimap-stats-total>
        共 {statsView.total} 个节点
      </div>
      {#each statsView.rows as row (row.typeId)}
        <div class="fl-minimap-stats-row" data-fl-minimap-stats-row={row.typeId}>
          {row.label} {row.count}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  /* 无容器壳：无定位（宿主 overlay 自定）；盒尺寸=props（几何单源）——仅
   * position: relative 为子层（canvas/overlay/统计）提供包含块，不改宿主定位。
   * token 全部「宿主可定制+缺省」形态（--fl-selection 先例）。 */
  .fl-minimap {
    position: relative;
    overflow: hidden;
    border: 1px solid var(--fl-minimap-border, #e2e8f0);
    border-radius: var(--fl-minimap-radius, 6px);
    background: var(--fl-minimap-bg, rgb(255 255 255 / 88%));
    cursor: pointer;
    touch-action: none;
    user-select: none;
    /* UA 原生控件随主题（票 22）：宿主挂载位在画布子树外——自设（.fl-canvas 同款） */
    color-scheme: var(--fl-color-scheme, light);
  }
  .fl-minimap-canvas {
    display: block;
    pointer-events: none;
  }
  .fl-minimap-svg {
    display: block;
  }
  /* 票 06：Canvas 档 SVG 只余视口矩形——绝对覆盖位图，纯 overlay 不动底图。 */
  .fl-minimap-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .fl-minimap-group {
    fill: none;
    stroke: var(--fl-minimap-border, #e2e8f0);
    stroke-width: 1;
  }
  .fl-minimap-node {
    fill: var(--fl-minimap-node, #cbd5e1);
  }
  .fl-minimap-edge {
    stroke: var(--fl-minimap-link, #64748b);
    stroke-width: 1;
  }
  .fl-minimap-viewport {
    fill: color-mix(in srgb, var(--fl-selection, #2563eb) 8%, transparent);
    stroke: var(--fl-selection, #2563eb);
    stroke-width: 1;
  }
  /* 悬浮统计（票 06）：非交互 overlay——pointer-events: none 不抢导航手势，亦无
   * 指针捕获；无内建交互语义。 */
  .fl-minimap-stats {
    position: absolute;
    top: 4px;
    left: 4px;
    max-width: calc(100% - 8px);
    padding: 3px 6px;
    overflow: hidden;
    font-size: 11px;
    line-height: 1.4;
    color: var(--fl-minimap-stats-fg, #334155);
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    background: var(--fl-minimap-stats-bg, #ffffff);
    border: 1px solid var(--fl-minimap-border, #e2e8f0);
    border-radius: 4px;
  }
  .fl-minimap-stats-total {
    font-weight: 600;
  }
</style>
