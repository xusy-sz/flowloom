<script lang="ts">
  /** CanvasView 根渲染组件：DOM 事件→归一化内核事件→controller.dispatchInput 管线
   * （票 01 起）；视口经 world 层 CSS 变换随动；选区高亮/框选矩形随选区机态渲染（票 04）。
   * 增量面：02/03 两路落位+连线；09/10 组框/子图；11 reroute；14 命令键（绑定表可查改
   * 存、量测/系统桥执行体在此覆写）；21 widget；31 右键菜单；33 nodeStates；36 锁单；
   * 13 focus/dim；50 a11y；51 校验单；52 边形状；53 跨线桥；56 导出环境发布；14 只读
   * 姿态（readOnly prop→controller 旁挂槽，画布根 data-fl-read-only；皆 props 贯入）；
   * 15 视口剔除（cull prop→cull.svelte.ts 派生面；挂载计数属性）；20 缩放档（lod prop→
   * lod-view.svelte.ts 派生面；基准档+逐节点回全量集贯入节点/边渲染）。 */
  import type { CanvasViewProps } from './canvas-props';
  import { focusActive } from './focus-props';
  import BreadcrumbBar from './BreadcrumbBar.svelte';
  import CanvasLinks from './CanvasLinks.svelte';
  import CanvasNodes from './CanvasNodes.svelte';
  import ContextMenu from './ContextMenu.svelte';
  import { copyToSystemClipboard, pasteFromSystemClipboard } from './clipboard';
  import { createContextMenuDom } from './context-menu';
  import { attachWheelGuard } from './input-normalize';
  import { createKeyboardBridge } from './keyboard';
  import { activeDescendantId, resolveCanvasLabels } from './labels';
  import { attachSidecarDecls } from './sidecar-props';
  import { attachExportEnvPublish } from './export-actions';
  import { createReadOnlyView } from './read-only-view.svelte';
  import NodeSearchBox from './NodeSearchBox.svelte';
  import TitleEditor from './TitleEditor.svelte';
  import Tooltip from './Tooltip.svelte';
  import { createNodePlacement } from './placement.svelte';
  import { createHoverTooltip } from './hover-tooltip.svelte';
  import { createTitleEdit } from './title-edit.svelte';
  import { createCullView } from './cull.svelte';
  import { createLodView } from './lod-view.svelte';
  import { createLiftView } from './lift-view.svelte';
  import LiftOverlay from './LiftOverlay.svelte';
  import { createCanvasPointer } from './canvas-pointer';
  import { createCanvasViewState } from './canvas-state.svelte';
  import { canvasClassOf, groupSelectedOf, worldTransformOf } from './canvas-surface';
  import { attachViewSizePublish } from './view-size';
  import { createAnimationView } from './animation-view.svelte';
  import { boxRect, graphToScreen, nodeSize } from '../kernel/index';

  let {
    controller,
    widgetComponents = {},
    nodeComponents = {},
    contextMenuItems,
    nodeStates,
    nodeLocks,
    connectionRules,
    edgeShape,
    edgeJump,
    labels,
    focus,
    readOnly,
    animation,
    cull,
    lod,
    lift,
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
    controller,
    lod: () => lod,
    scale: () => viewport.scale,
    selected: () => selection.selected,
    titleEditNodeId: () => titleEdit.open?.nodeId,
  });
  // 抬升查看（票 22）：侧车+卡几何+内建触发——lift-view.svelte.ts
  const liftView = createLiftView({
    controller,
    lift: () => lift,
    nodeComponents: () => nodeComponents,
    animation: () => animation,
    root: () => root,
  });
  // svelte-ignore state_referenced_locally
  const pointer = createCanvasPointer(controller, () => root);
  // 悬停 tooltip 接线（票 15 跟随件）：hover-tooltip 工具模块（title-edit 先例同款）
  // svelte-ignore state_referenced_locally
  const hoverTip = createHoverTooltip({
    controller,
    graph: () => graph,
    selection: () => selection,
    link: () => link,
    reroute: () => reroute,
    root: () => root,
    editing: () => titleEdit.open !== undefined,
  });
  const tooltip = $derived(hoverTip.tip);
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
  // 只读姿态观察面（票 14）：prop 声明式绑定+翻转收场（搜索/改名框）+反应式值。
  // svelte-ignore state_referenced_locally
  const readOnlyView = createReadOnlyView(controller, place, titleEdit);
  // 键盘桥（票 50）：隔离守卫→空格平移分流→命令键→机内派发的三道次序单点。
  const keys = createKeyboardBridge({ controller, machine: () => machine });
  // aria 面（票 50）：词表解析+activedescendant 跟随（图序末位锚点单源）。
  const ariaLabels = $derived(resolveCanvasLabels(labels));
  const activeDescendant = $derived(
    activeDescendantId(graph.nodes, selection.selected, idPrefix),
  );
  $effect(() =>
    view.subscribe(() => {
      readOnlyView.onNotify();
      lodView.onNotify();
    }),
  );
  // 只读 prop 声明式绑定（票 14）：undefined 不碰槽；true/false 写槽；卸载复位。
  $effect(() => readOnlyView.bindProp(readOnly));
  // 拖线空白落点钩子接线（票 03）：连线机空白终局→同款搜索面板（携起拖端口）
  $effect(() => {
    controller.onLinkEmptyDrop = place.openLinkSearch;
    return () => {
      if (controller.onLinkEmptyDrop === place.openLinkSearch) {
        controller.onLinkEmptyDrop = undefined;
      }
    };
  });
  // 旁边声明贯入（票 36/51/52——sidecar-props.ts）+导出环境发布（票 56：nodeStates
  // 袋+主题镜像 tokens.css 级联——export-actions.ts）。
  $effect(() => attachSidecarDecls(controller, { nodeLocks, connectionRules, edgeShape }));
  $effect(() => attachExportEnvPublish(controller, nodeStates));
  // 命令执行体的渲染层覆写（票 14）：量测/系统桥类闭包画布根与系统剪贴板——无头
  // 占位在此替换；键位与工具条按钮同走 controller.commands（票 50 增 activate-selection）。
  $effect(() => {
    controller.commands.setRunner('fl:fit-view', fitView);
    controller.commands.setRunner('fl:activate-selection', place.activateSelection);
    controller.commands.setRunner('fl:copy', () => copyToSystemClipboard(controller));
    controller.commands.setRunner('fl:paste', () => void pasteFromSystemClipboard(controller));
  });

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

  const worldTransform = $derived(worldTransformOf(viewport));

  const canvasClass = $derived(canvasClassOf(machine));

  /** 组框选中态（票 09）：组全成员皆在选区=整组被选中（点组框即成员全选的面）。 */
  function isGroupSelected(memberIds: string[]): boolean {
    return groupSelectedOf(memberIds, selection.selected);
  }

  /** 面包屑点击：跳到该前缀路径（量自身容器尺寸做适配兜底——无 LRU 记忆时）。 */
  function crumbTarget(index: number): void {
    const path = controller.getNavPath().slice(0, index);
    const el = root;
    const fitSize =
      el === undefined ? undefined : { width: el.clientWidth, height: el.clientHeight };
    controller.navigateTo(path, fitSize);
  }

  /** 一键全图适配（量自身容器尺寸；空图/零尺寸 no-op）。 */
  export function fitView(margin?: number): boolean {
    const el = root;
    if (el === undefined) return false;
    return controller.fitView(el.clientWidth, el.clientHeight, margin);
  }
</script>

<div
  bind:this={root}
  class={canvasClass}
  tabindex="0"
  role="application"
  aria-label={ariaLabels.canvas}
  aria-activedescendant={activeDescendant}
  data-fl-node-count={graph.nodes.length}
  data-fl-edge-count={graph.edges.length}
  data-fl-mounted-node-count={culler.nodes?.length ?? graph.nodes.length}
  data-fl-focus-active={focusActive(focus)}
  data-fl-read-only={readOnlyView.active ? 'true' : undefined}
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
  <div class="fl-world" data-fl-world style:transform={worldTransform}>
    {#each (culler.groups ?? graph.groups) as group (group.id)}
      <!-- 组框（票 09）：层级在边/节点之下；命中判定在内核坐标面，DOM 不吞事件 -->
      <div
        class="fl-group"
        class:fl-group-selected={isGroupSelected(group.memberIds)}
        data-fl-group={group.id}
        style:left="{group.x}px"
        style:top="{group.y}px"
        style:width="{group.width}px"
        style:height="{group.height}px"
      ></div>
    {/each}
    <!-- 连线渲染（票 15 抽 CanvasLinks：曲线/箭头/端口点/中继点/预览；票 19 选中邻接高亮、票 35 箭头+scale 贯入） -->
    <CanvasLinks
      registry={controller.registry}
      subgraphs={graph.subgraphs}
      graph={graph}
      linkGesture={link.gesture}
      rerouteGesture={reroute.gesture}
      selected={selection.selected}
      scale={viewport.scale}
      {edgeShape}
      {edgeJump}
      {focus}
      cull={culler.edgeCull}
      lod={lodView}
    />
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
    {#if selection.gesture.kind === 'box'}
      {@const rect = boxRect(selection.gesture)}
      <div
        class="fl-selection-box"
        data-fl-selection-box
        style:left="{rect.x}px"
        style:top="{rect.y}px"
        style:width="{rect.width}px"
        style:height="{rect.height}px"
      ></div>
    {/if}
  </div>
  <LiftOverlay {liftView} prefix={liftPrefix} />
  {#if place.search !== undefined}
    <NodeSearchBox
      controller={controller}
      graphPoint={place.search.graph}
      screenPoint={place.search.screen}
      linkOrigin={place.search.linkOrigin}
      onClose={place.closeSearch}
    />
  {/if}
  {#if titleEdit.open !== undefined}
    <TitleEditor
      controller={controller}
      nodeId={titleEdit.open.nodeId}
      initial={titleEdit.open.initial}
      screen={titleEdit.open.screen}
      width={titleEdit.open.width}
      onCommit={titleEdit.commit}
      onCancel={titleEdit.cancel}
    />
  {/if}
  {#if contextMenuItems !== undefined}
    <ContextMenu {controller} items={contextMenuItems} />
  {/if}
  {#if tooltip !== undefined}
    <Tooltip title={tooltip.title} typeId={tooltip.typeId} x={tooltip.x} y={tooltip.y} />
  {/if}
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
    outline: none;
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
   * （.fl-node 同款规则住 CanvasNodes——节点渲染票 21 起内部件化） */
  .fl-group,
  .fl-selection-box {
    box-sizing: border-box;
  }
  .fl-group {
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
  .fl-selection-box {
    position: absolute;
    border: 1px solid var(--fl-selection, #2563eb);
    background: color-mix(in srgb, var(--fl-selection, #2563eb) 8%, transparent);
    pointer-events: none;
  }
</style>
