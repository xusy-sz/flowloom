<script lang="ts">
  /** CanvasView 根渲染组件：DOM 事件→归一化内核事件→controller.dispatchInput 管线
   * （票 01 起）；视口经 world 层 CSS 变换随动；选区高亮/框选矩形随选区机态渲染（票 04）。
   * 增量面：02/03 两路落位+连线；09/10 组框/子图；11 reroute；14 命令键（绑定表可查改
   * 存、量测/系统桥执行体在此覆写）；21 widget；31 右键菜单；33 nodeStates；36 锁单；
   * 13 focus/dim；50 a11y；51 校验单；52 边形状；53 跨线桥；56 导出环境发布；14 只读
   * 姿态（readOnly prop→controller 旁挂槽，画布根 data-fl-read-only；皆 props 贯入）；
   * 15 视口剔除（cull prop→cull.svelte.ts 派生面；挂载计数属性）；20 缩放档（lod prop→
   * lod-view.svelte.ts 派生面；基准档+逐节点回全量集贯入节点/边渲染）。
   * 19 世界坐标 overlay 槽（overlay/overlayInteractive 原样贯入 CanvasOverlay 内件：
   * 宿主 Snippet 渲染在 .fl-world、节点之后；缺省零 DOM，纯呈现旁挂零图面影响）。 */
  import type { CanvasViewProps } from './canvas-props';
  import { focusActive } from './focus-props';
  import BreadcrumbBar from './BreadcrumbBar.svelte';
  import CanvasBackground from './CanvasBackground.svelte';
  import CanvasEdgeLayer from './CanvasEdgeLayer.svelte';
  import CanvasGroups from './CanvasGroups.svelte';
  import CanvasLinks from './CanvasLinks.svelte';
  import CanvasNodes from './CanvasNodes.svelte';
  import CanvasOverlay from './CanvasOverlay.svelte';
  import CanvasOverlays from './CanvasOverlays.svelte';
  import CanvasSelectionBox from './CanvasSelectionBox.svelte';
  import BatchConnectHandle from './BatchConnectHandle.svelte';
  import { createBatchConnectView } from './batch-connect-view.svelte';
  import EdgeCutButton from './EdgeCutButton.svelte';
  import { createContextMenuDom } from './context-menu';
  import { attachWheelGuard } from './input-normalize';
  import { createKeyboardBridge } from './keyboard';
  import { activeDescendantId, resolveCanvasLabels } from './labels';
  import { attachSidecarDecls } from './sidecar-props';
  import { attachExportEnvPublish } from './export-actions';
  import { createReadOnlyView } from './read-only-view.svelte';
  import { createInputView } from './input-view.svelte';
  import SnapGuides from './SnapGuides.svelte';
  import { createSnapView } from './snap-view.svelte';
  import { createNodePlacement } from './placement.svelte';
  import { createHoverTooltip } from './hover-tooltip.svelte';
  import { createTitleEdit } from './title-edit.svelte';
  import { createCullView } from './cull.svelte';
  import { createLodView } from './lod-view.svelte';
  import { createLiftView } from './lift-view.svelte';
  import { createCanvasPointer } from './canvas-pointer';
  import { createCanvasViewState } from './canvas-state.svelte';
  import { createEdgeView } from './edge-view.svelte';
  import { createEdgeLayerView } from './edge-layer-view.svelte';
  import { createGroupHoverView } from './group-hover.svelte';
  import { canvasClassOf, worldTransformOf } from './canvas-surface';
  import {
    attachCommandRunners,
    attachExitRunners,
    attachLinkEmptyDrop,
    createCrumbTarget,
    fitViewOf,
  } from './canvas-wiring';
  import { attachViewSizePublish } from './view-size';
  import { createAnimationView } from './animation-view.svelte';
  import { graphToScreen, nodeSize } from '../kernel/index';

  let {
    controller,
    widgetComponents = {},
    nodeComponents = {},
    edgeComponent,
    edgeLayer,
    contextMenuItems,
    nodeStates,
    nodeLocks,
    connectionRules,
    edgeShape,
    edgeJump,
    edgeTools,
    edgeHidden,
    labels,
    focus,
    readOnly,
    input,
    animation,
    cull,
    lod,
    lift,
    background,
    overlay,
    overlayInteractive,
    snap,
    onBatchConnect,
  }: CanvasViewProps = $props();
  let root: HTMLDivElement | undefined = $state();
  /** 节点 DOM id 前缀（票 50 aria-activedescendant 引用面）：实例随机前缀保多画布文档级唯一。 */
  const idPrefix = `fl-${Math.random().toString(36).slice(2, 8)}`;
  /** 抬升卡片 DOM id 前缀（票 22 复核）：独立随机前缀，不与节点 id 命名空间共享。 */
  const liftPrefix = `fl-lift-${Math.random().toString(36).slice(2, 8)}`;
  // 反应式镜像（票 15 后外置 canvas-state.svelte.ts）：初值捕获+订阅直写。
  const view = createCanvasViewState(controller);
  const graph = $derived(view.graph);
  const viewport = $derived(view.viewport);
  const machine = $derived(view.machine);
  const selection = $derived(view.selection);
  const link = $derived(view.link);
  const reroute = $derived(view.reroute);
  const breadcrumb = $derived(view.breadcrumb);
  const viewSize = $derived(view.viewSize);
  // 落位两路接线（票 02）+票 15 双击面收口（普通节点分派标题编辑）——工具模块持态
  // svelte-ignore state_referenced_locally
  const titleEdit = createTitleEdit(controller, () => graph);
  // 视图尺寸订阅（票 15）：槽变更直写镜像（订阅即现值校正——发布先于挂载也不丢）
  $effect(() => view.syncViewSize());
  // 动画驱动挂载（票 12）+run 起/落代次（票 15）：props 走 getter（run 起点读）。
  const animationLook = () => ({ edgeShape, edgeJump, lift });
  const runEpoch = createAnimationView(controller, () => root, () => animation, animationLook);
  // 视口剔除派生面（票 15，09 §6）：接线外置 cull.svelte.ts；输入全走 getter——缺省关
  // svelte-ignore state_referenced_locally
  const culler = createCullView({
    controller,
    cull: () => cull,
    graph: () => graph,
    viewport: () => viewport,
    viewSize: () => viewSize,
    selection: () => selection.selected,
    titleEditNodeId: () => titleEdit.open?.nodeId,
    linkOriginNodeId: () => (link.gesture.kind === 'drag' ? link.gesture.origin.nodeId : undefined),
    rerouteEdgeId: () => (reroute.gesture.kind === 'drag' ? reroute.gesture.edgeId : undefined),
    runEpoch: () => runEpoch.value,
  });
  // 缩放档派生面（票 20，19 §2/§4）：基准档由 viewport.scale 解析；覆盖集一次算成
  // 集合（选中/标题编辑/宿主 fullIds，抬升节点豁免选中路——22 侧车缝）。
  // svelte-ignore state_referenced_locally
  const lodView = createLodView({
    controller, lod: () => lod, scale: () => viewport.scale,
    selected: () => selection.selected, titleEditNodeId: () => titleEdit.open?.nodeId,
  });
  // 抬升查看（票 22）：侧车+卡几何+内建触发——lift-view.svelte.ts
  const liftView = createLiftView({
    controller, lift: () => lift, nodeComponents: () => nodeComponents,
    animation: () => animation, root: () => root,
  });
  // 悬停 tooltip 接线（票 15 跟随件）：hover-tooltip 工具模块（title-edit 先例同款）
  // svelte-ignore state_referenced_locally
  const hoverTip = createHoverTooltip({
    controller, graph: () => graph, selection: () => selection, link: () => link,
    reroute: () => reroute, root: () => root, editing: () => titleEdit.open !== undefined,
  });
  const tooltip = $derived(hoverTip.tip);
  // 分组悬浮面（票 10）：组框悬浮/成员选中时显现折叠钮——命中派生走内核 hitTestGroup
  // 单源（折叠组吃压缩卡片盒）；纯呈现零图面影响。
  const groupHover = createGroupHoverView({
    graph: () => graph, viewport: () => viewport, root: () => root,
  });
  const place = createNodePlacement({
    controller,
    viewport: () => viewport,
    graph: () => graph,
    machine: () => machine,
    root: () => root,
    selection: () => selection.selected,
    liftContent: (node) => liftView.activate(node),
    editTitle: (node) => {
      const topLeft = graphToScreen(viewport, { x: node.x, y: node.y });
      const width = nodeSize(
        { registry: controller.registry, subgraphs: graph.subgraphs },
        node,
      ).width;
      titleEdit.begin(node.id, topLeft, width * viewport.scale);
    },
  });
  // 多选批量连线（票 16）：连接柄+预览+结果回调（接线住 batch-connect-view.svelte.ts）
  const batchConnect = createBatchConnectView({
    controller, root: () => root, openLinkSearch: place.openLinkSearch,
    onResult: () => onBatchConnect,
  });
  // 只读姿态观察面（票 14）：prop 声明式绑定+翻转收场（搜索/改名框）+反应式值。
  // svelte-ignore state_referenced_locally
  const readOnlyView = createReadOnlyView(controller, place, titleEdit);
  // 边交互接线（票 13/14 组合件 edge-view.svelte.ts）：悬停命中+剪断工具；只读/
  // 触屏/隐藏态不启用剪断；进入 edgeHidden 清边选中（零图变零快照）。
  // svelte-ignore state_referenced_locally
  const edgeView = createEdgeView({
    controller,
    root: () => root,
    edgeShape: () => edgeShape,
    enabled: () => edgeTools === true && !readOnlyView.active,
    hidden: () => edgeHidden === true,
    graph: () => graph,
    viewport: () => viewport,
  });
  // 2D 基础边层（票 18，edge-layer-view.svelte.ts）：canvas 只画简单边基础描边。
  // svelte-ignore state_referenced_locally
  const edgeCanvas = createEdgeLayerView(controller, () => view, () => edgeView.hover.edgeId,
    () => ({ edgeLayer, edgeComponent, edgeJump, focus, edgeShape, runEpoch: runEpoch.value }));
  // 输入配置声明式槽（票 02/04，input-view.svelte.ts）：挂载前条件值捕获+变更写入；
  // 指针档同槽声明式绑定（`data-fl-empty-drag` 数据钩与指针路由同读镜像——复核 C）。
  // svelte-ignore state_referenced_locally
  const inputView = createInputView(controller);
  // 拖拽吸附接线（票 08，snap-view.svelte.ts）：prop 声明式槽+参考线镜像。
  // svelte-ignore state_referenced_locally
  const snapView = createSnapView(controller);
  // 画布根指针接线：第三参=指针配置 getter（与数据钩同源，路由不另读 controller 槽）。
  const pointer = createCanvasPointer(controller, () => root, () => inputView.pointer);
  // 键盘桥（票 50）：隔离守卫→空格平移分流→命令键→机内派发的三道次序单点。
  const keys = createKeyboardBridge({ controller, machine: () => machine });
  const ariaLabels = $derived(resolveCanvasLabels(labels));
  $effect(() =>
    view.subscribe(() => {
      readOnlyView.onNotify();
      lodView.onNotify();
    }),
  );
  // 只读 prop 声明式绑定（票 14）：undefined 不碰槽；true/false 写槽；卸载复位。
  $effect(() => readOnlyView.bindProp(readOnly));
  // 输入 prop 声明式绑定（票 02）：undefined 不碰槽；变更写条件；卸载恢复挂载前值。
  $effect(() => inputView.bindProp(input));
  // 吸附 prop 声明式绑定（票 08）：undefined/false=关；变更即写；卸载复位关。
  $effect(() => snapView.bindProp(snap));
  // 拖线空白落点钩子接线（票 03；票 01 抽件 canvas-wiring.ts）：连线机空白终局同款面板。
  $effect(() => attachLinkEmptyDrop(controller, place));
  // 旁边声明贯入（票 36/51/52——sidecar-props.ts）+导出环境发布（票 56：nodeStates
  // 袋+主题镜像 tokens.css 级联——export-actions.ts）。
  $effect(() => attachSidecarDecls(controller, { nodeLocks, connectionRules, edgeShape }));
  $effect(() => attachExportEnvPublish(controller, nodeStates));
  // 命令执行体渲染层覆写（票 14；票 01 抽件 canvas-wiring.ts）：量测/系统桥闭包。
  $effect(() => attachCommandRunners(controller, fitView, place));
  // 出口命令覆写（票 03）：DOM 焦点转移（有在途手势 no-op——不抢取消手势）。
  $effect(() => attachExitRunners(controller, () => root));

  // wheel 守卫（passive:false 防 preventDefault 告警——接线面在 input-normalize）
  $effect(() => attachWheelGuard(root, controller));

  // 视图尺寸发布（票 45）：量自身容器写 viewSize 旁挂缓存（接线细节在 view-size.ts）。
  $effect(() => attachViewSizePublish(controller, root));

  // 右键菜单 DOM 接线（票 31）：opt-out/隔离让位/压系统菜单/归一化——context-menu.ts
  // svelte-ignore state_referenced_locally
  const menu = createContextMenuDom({
    controller,
    items: () => contextMenuItems,
    root: () => root,
  });

  /** 面包屑点击：跳到该前缀路径（量自身容器尺寸做适配兜底——无 LRU 记忆时）。 */
  const crumbTarget = createCrumbTarget(controller, () => root);

  /** 一键全图适配（量自身容器尺寸；空图/零尺寸 no-op）。 */
  export function fitView(margin?: number): boolean {
    return fitViewOf(controller, root, margin);
  }
</script>

<div
  bind:this={root}
  class={canvasClassOf(machine)}
  tabindex="0"
  role="application"
  aria-label={ariaLabels.canvas}
  aria-activedescendant={activeDescendantId(graph.nodes, selection.selected, idPrefix)}
  data-fl-node-count={graph.nodes.length}
  data-fl-edge-count={graph.edges.length}
  data-fl-mounted-node-count={culler.nodes?.length ?? graph.nodes.length}
  data-fl-focus-active={focusActive(focus)}
  data-fl-read-only={readOnlyView.active ? 'true' : undefined}
  data-fl-edge-hidden={edgeHidden === true ? 'true' : undefined}
  data-fl-empty-drag={inputView.pointer.emptyDrag === 'pan' ? 'pan' : undefined}
  data-fl-lift-active={liftView.active ? 'true' : undefined}
  onpointerdown={pointer.onPointerDown}
  onpointermove={pointer.onPointerMove}
  onpointerup={pointer.onPointerUp}
  onpointercancel={pointer.onPointerCancel}
  onblur={keys.onBlur}
  onkeydown={keys.onKeyDown}
  onkeyup={keys.onKeyUp}
  ondblclick={place.onDblClick}
  oncontextmenu={menu.onContextMenu}
  ondragover={place.onDragOver}
  ondrop={place.onDrop}
  onpointerover={hoverTip.onPointerOver}
  onpointerleave={hoverTip.clearHover}
>
  {#if breadcrumb.length > 1}
    <BreadcrumbBar crumbs={breadcrumb} onNavigate={crumbTarget} />
  {/if}
  <div class="fl-world" data-fl-world style:transform={worldTransformOf(viewport)}>
    <CanvasBackground {background} {viewport} />
    <CanvasGroups
      groups={culler.groups ?? graph.groups}
      selected={selection.selected}
      {controller}
      hoveredGroupId={groupHover.hoveredGroupId} readOnly={readOnlyView.active}
      {viewport} {viewSize}
    />
    <!-- 2D 基础边层（票 18）：简单边基础描边走位图，层序在组框后、SVG 连线前 -->
    {#if !edgeHidden && edgeCanvas.mode === 'canvas'}
      <CanvasEdgeLayer plan={edgeCanvas.plan} {viewport} onFail={edgeCanvas.unavailable} />
    {/if}
    <!-- 连线渲染（票 15 抽 CanvasLinks：曲线/箭头/端口点/中继点/预览；票 19 选中邻接高亮、票 35 箭头、票 14 edgeHidden 卸载整层） -->
    {#if !edgeHidden}
    <CanvasLinks
      registry={controller.registry}
      subgraphs={graph.subgraphs}
      graph={graph}
      linkGesture={link.gesture}
      rerouteGesture={reroute.gesture}
      selected={selection.selected}
      edgeSelection={selection.edges} hoveredEdge={edgeView.hover.edgeId}
      scale={viewport.scale}
      {edgeShape}
      {edgeJump}
      {edgeComponent}
      {focus}
      cull={culler.edgeCull}
      lod={lodView}
      canvasEdgeIds={edgeCanvas.canvasEdgeIds}
    />
    {/if}
    <!-- 节点渲染（票 21 起抽内部件 CanvasNodes：退化形/三段形两态+widget 供件+
         事件隔离——盒契约 DOM 盒=kernel 派生矩形；平移态（空格按住/平移中）
         隔离让位=pointer 转发画布起平移） -->
    <CanvasNodes
      {controller}
      {graph}
      nodes={culler.nodes ?? graph.nodes}
      selected={selection.selected}
      panYield={machine.panning || machine.spaceDown}
      {widgetComponents}
      {nodeComponents}
      {nodeStates}
      {idPrefix}
      collapseLabel={ariaLabels.collapseNode}
      expandLabel={ariaLabels.expandNode}
      {focus}
      readOnly={readOnlyView.active}
      lod={lodView}
    />
    <!-- 吸附参考线（票 08）：世界坐标、节点之上、pointer-events:none（不合成画布事件） -->
    <SnapGuides guides={snapView.guides} {viewport} {viewSize} />
    <!-- 多选批量连线柄（票 16）：≥2 普通节点选中时出柄+拖动预览；空白穿透 -->
    <BatchConnectHandle view={batchConnect} />
    {#if selection.gesture.kind === 'box'}
      <CanvasSelectionBox gesture={selection.gesture} />
    {/if}
    <CanvasOverlay {overlay} interactive={overlayInteractive} />
  </div>
  <!-- 边悬停剪断钮（票 14）：画布本地屏幕坐标定位，只吃自身命中面 -->
  <EdgeCutButton target={edgeView.tools.target} onCut={edgeView.tools.cut} />
  <CanvasOverlays
    {controller}
    {liftView}
    {liftPrefix}
    {place}
    {titleEdit}
    {contextMenuItems}
    {tooltip}
  />
</div>

<style>
  .fl-canvas {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--fl-canvas-bg, #f6f7f9);
    /* UA 原生控件随主题（票 22）：范围限画布子树（tokens.css --fl-color-scheme 供值
     * ——不 import 该表=light 降级）；不在 :root 设 color-scheme 扰动宿主文档 */
    color-scheme: var(--fl-color-scheme, light);
    touch-action: none;
    user-select: none;
  }
  /* 焦点环（票 03）：键盘聚焦可见、鼠标点选不出现（:focus-visible 语义）；
   * 2px 内缩 outline（不占布局；forced-colors 由 UA 接管——不用 box-shadow） */
  .fl-canvas:focus-visible {
    outline: 2px solid var(--fl-focus-ring, #2563eb);
    outline-offset: -2px;
  }
  .fl-canvas.fl-pan-mode {
    cursor: grab;
  }
  .fl-canvas.fl-panning {
    cursor: grabbing;
  }
  .fl-world {
    position: absolute;
    top: 0;
    left: 0;
    /* 尺寸=画布（变换容器本无需尺寸，但 .fl-edges svg 的 100% 视口由此取值——
     * 零尺寸 svg 视口不建圆形子件绘制区的引擎坑，票 19 实验实锤；图坐标越界
     * 内容经 svg overflow:visible 照常绘制） */
    width: 100%;
    height: 100%;
    transform-origin: 0 0;
  }
  /* 帧族 border-box（票 18）：kernel 矩形是命中/端口锚定/包围盒的单一几何源，
   * 装饰（padding/border）必须含在 kernel width/height 内——DOM 盒=kernel 矩形
   * （.fl-node 同款规则住 CanvasNodes——节点渲染票 21 起内部件化）。组框/框选框
   * 规则随渲染层迁 CanvasGroups/CanvasSelectionBox（票 01/集成期抽件）；此处
   * :global 保留帧族声明供盒模型静态审计（票 18 扫描面不扩），与组件内同值声明
   * 并存——非第二数值源。 */
  .fl-world :global(.fl-group),
  .fl-world :global(.fl-selection-box) {
    box-sizing: border-box;
  }
</style>
