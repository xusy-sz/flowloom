/** createCanvasController：内核门面（无头——不 import svelte/DOM，可 node 单测）：持有图+视口+选区、
 * 命令派发（kernel 纯函数）、快照 undo/redo、变更订阅（视口/导航不入 undo）；装配见 controller-wiring.ts。 */
import type {
  AlignAxis,
  AutoLayoutOptions,
  BatchConnectTarget,
  Bounds,
  CanvasEdge,
  CanvasGraphState,
  CanvasNode,
  CanvasUiFormat,
  CanvasViewport,
  ConnectionRules,
  ContextHit,
  ContextMenuOpen,
  EdgeShape,
  DefSource,
  DistributeAxis,
  KernelInputEvent,
  NodeLockInput,
  NodeRegistry,
  Point,
  PortHit,
  SnapArena,
  SnapGuide,
  SnapOptions,
  SnapshotStore,
  StackNodesOptions,
  ViewportLimits,
} from '../kernel/index';
import type {
  AnimationDriver,
  CanvasController,
  CanvasControllerOptions,
  SetZoomOptions,
} from './controller-types';
import type { DispatchLoop } from './dispatch-loop';
import { createGraphIdSource } from './ids';
import type { LayoutCommands } from './layout-actions';
import type { SubgraphCommands } from './subgraph-actions';
import type { Pasteboard } from './clipboard';
import type { DuplicateActions } from './duplicate-actions';
import type { Placement } from './placement';
import type { ExternalGate } from './external-actions';
import { CommandActions } from './command-actions';
import { wiringHostOf, wireCommands, wireController } from './controller-wiring';
import { createViewSizeSlot } from './view-size';
import { ReadOnlySlot } from './read-only-slot';
import { LiftSlot } from './lift-slot';
import { AnimationFacade } from './animation-gate';
import { ExportActions, createExportEnvSlot, exportHostOf } from './export-actions';
import type { ExportImageOptions, ExportPngOptions } from './export-image';
import type { CanvasInputPointer, ResolvedInputPointer } from './input-props';
import { SubgraphNavigation, type FitSize } from './subgraph-navigation';
import { NavigationCommands, navigationHostOf } from './navigation-actions';
import { convertSelectionToSubgraph } from './subgraph-convert';
import { HistoryCommands, type HistoryEntry } from './history-actions';
import type { NodeEdgeCommands } from './node-edge-actions';
import type { ViewportCommands } from './viewport-actions';
import { SnapActions } from './snap-actions';
import { runBatchConnect } from './batch-connect-actions';
import type { GapActions } from './gap-actions';
import {
  DEFAULT_VIEWPORT_LIMITS,
  containerViewAt,
  createGraph,
  createSnapshotStore,
  pruneSelection,
  pruneSubgraphCascades,
  selectedNodes,
  toUiFormat,
  withContainer,
} from '../kernel/index';

class CanvasControllerImpl extends AnimationFacade implements CanvasController {
  readonly registry: NodeRegistry;
  /** 根态（快照/序列化/记录集持有面）。装配面公开（ControllerInternals 内部缝——类不出模块）。 */
  root: CanvasGraphState;
  /** 当前容器视图缓存（交互面——getState/交互机/命令的镜头）。 */
  graph: CanvasGraphState;
  readonly limits: ViewportLimits;
  readonly snapshots: SnapshotStore<CanvasGraphState>;
  private readonly listeners = new Set<() => void>();
  /** 节点/边/组/子图四类 id 取号单点（计数器住门面——kernel 只持纯函数，见 ids.ts）。 */
  readonly ids = createGraphIdSource();
  /** 子图导航状态面（路径+回溯栈+视口 LRU——视口域不入 undo）。装配面公开
   * （ControllerInternals 内部缝——类不出模块）。 */
  readonly nav: SubgraphNavigation;
  /** 导航命令委托壳（集成期抽件：四导航方法+路径/面包屑查询——零快照域）。 */
  private readonly navigator: NavigationCommands;
  /** 落位/排布与分组/子图转换/外部摄入命令面——placement/layout-actions/subgraph-actions/external-actions。 */
  private readonly placement: Placement;
  private readonly layout: LayoutCommands;
  private readonly subgraph: SubgraphCommands;
  protected readonly external: ExternalGate;
  /** 票 01 拆件腾行三协作件：历史还原/节点边直连/视口命令——门面只留委托，
   * 后续历史时间线（票 05）、边数据（票 15）、缩放控制（票 04）在协作件扩面。 */
  private readonly history: HistoryCommands;
  private readonly edits: NodeEdgeCommands;
  private readonly viewports: ViewportCommands;
  /** 批量位置预览/收口面（票 07 间距手柄手势路——拖动帧不落快照）。 */
  private readonly gap: GapActions;
  /** 票 14 起命令注册制面（命令表+绑定表+内建命令执行体——command-actions.ts）。 */
  readonly commands: CommandActions;
  readonly viewSize = createViewSizeSlot();
  /** 吸附协作者（票 08）：CanvasView.snap 配置槽+参考线+候选场（内部缝）。 */
  private readonly snapActions = new SnapActions(() => this.viewSize.get());
  /** 只读姿态旁挂槽（票 14）：真源住本槽，派发环与命令面只读镜像。 */
  private readonly readOnlySlot = new ReadOnlySlot(
    () => this.loop,
    () => this.notify(),
  );
  /** 抬升侧车（票 22）：liftedId+开场 run——旁挂纪律见 lift-slot.ts（零快照零序列化）。 */
  protected readonly liftSlot = new LiftSlot({
    view: () => this.graph,
    source: () => this.sizeSource(),
    driver: () => this.animationDriver,
    notify: () => this.notify(),
  });
  /** 三机派发环（视口机+连线机+选区机状态与 dispatchInput 织入——dispatch-loop.ts）。 */
  readonly loop: DispatchLoop;
  /** 票 05 粘贴状态对（票 21 起 Pasteboard 承载——clipboard.ts）。 */
  private readonly pasteboard: Pasteboard;
  /** 票 03 选区复制协作者（命令/程序化/Alt 拖拽三路共用——duplicate-actions.ts）。 */
  private readonly duplicate: DuplicateActions;
  /** 导出面（票 56）：exportSVG/exportPNG 实现体+导出环境旁挂槽（export-actions.ts）。 */
  readonly exportEnv = createExportEnvSlot();
  private readonly exports: ExportActions;
  onLinkEmptyDrop: ((origin: PortHit, at: Point) => void) | undefined;
  /** 动画驱动缝（票 12；渲染层挂/卸赋值/清空——语义见 controller-types）。 */
  animationDriver: AnimationDriver | undefined;
  onNodeDoubleClick: ((node: CanvasNode, screen: Point) => boolean | void) | undefined;

  constructor(options: CanvasControllerOptions) {
    super();
    this.registry = options.registry;
    // subgraphs 缺省归一：JS 宿主的 initialGraph 可能缺第四键（TS 面类型必填）
    const initial = options.initialGraph ?? createGraph();
    this.root = initial.subgraphs ? initial : { ...initial, subgraphs: [] };
    this.limits = options.viewportLimits ?? DEFAULT_VIEWPORT_LIMITS;
    // 子图导航装配（票 10）：返回值装配保 readonly 赋值面
    this.nav = new SubgraphNavigation({
      root: () => this.root,
      viewport: () => this.loop.viewport,
      setViewport: (viewport) => this.loop.setViewportSilent(viewport),
      source: () => this.sizeSource(),
    });
    this.navigator = new NavigationCommands(navigationHostOf(this));
    const wired = wireController(options.initialViewport, wiringHostOf(this));
    this.loop = wired.loop;
    this.placement = wired.placement;
    this.layout = wired.layout;
    this.subgraph = wired.subgraph;
    this.pasteboard = wired.pasteboard;
    this.duplicate = wired.duplicate;
    this.external = wired.external;
    this.edits = wired.edits;
    this.viewports = wired.viewports;
    this.gap = wired.gap;
    this.graph = containerViewAt(this.root, []);
    this.snapshots = createSnapshotStore(this.root, options.undoLimit ?? 100);
    this.history = new HistoryCommands({
      snapshots: this.snapshots,
      notify: () => this.notify(),
      restoreRoot: (state) => {
        this.root = state;
        this.nav.clamp();
        this.refreshView();
        this.loop.selectionState = pruneSelection(this.loop.selectionState, this.graph);
      },
    });
    this.commands = wireCommands(this, wired.keyboard);
    this.exports = new ExportActions(exportHostOf(this));
  }

  getState = (): CanvasGraphState => this.graph;
  getViewport = (): CanvasViewport => this.loop.viewport;
  getViewportMachineState = () => this.loop.machineState;
  getSelectionState = () => this.loop.selectionState;
  getSelectedNodes = (): CanvasNode[] =>
    selectedNodes(this.graph, this.loop.selectionState.selected);
  /** 选中边对象数组（票 13）：投影与状态单源归派发环（选区态持有者）。 */
  getSelectedEdges = (): CanvasEdge[] => this.loop.getSelectedEdges();
  /** 程序化边选中（票 13）：迁移/通知归派发环；零图变零快照（选区是交互态）。 */
  selectEdge(edgeId: string, options?: { readonly additive?: boolean }): boolean {
    return this.loop.selectEdge(edgeId, options?.additive === true);
  }
  /** 清空边选中（票 14 edgeHidden 进入路）：零图变零快照——见 controller-types。 */
  clearEdgeSelection = (): boolean => this.loop.clearEdgeSelection();
  getLinkState = () => this.loop.linkState;
  getRerouteState = () => this.loop.rerouteState;
  getNavPath = (): readonly string[] => this.navigator.path();
  getBreadcrumb = (): { id: string; name: string }[] => this.navigator.breadcrumb();
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  addNode = (node: CanvasNode): void => this.edits.addNode(node);

  placeNode(typeId: string, x: number, y: number): CanvasNode {
    return this.placement.place(typeId, x, y);
  }

  placeNodeConnected(
    typeId: string,
    x: number,
    y: number,
    origin: PortHit,
  ): { node: CanvasNode; edge: CanvasEdge | undefined } {
    return this.placement.placeConnected(typeId, x, y, origin);
  }

  removeNode = (nodeId: string): void => this.edits.removeNode(nodeId);

  addEdge = (edge: CanvasEdge): void => this.edits.addEdge(edge);

  /** 多选批量连线（票 16）：恰一张快照；只读拦命令路，纯内核面恒放行——见接口 JSDoc。 */
  connectSelectionTo = (target: BatchConnectTarget) => runBatchConnect(wiringHostOf(this), target);

  /** 单边删除（票 14 剪断）：恰一张快照/未知 false——语义见 controller-types。 */
  removeEdge = (edgeId: string): boolean => this.edits.removeEdge(edgeId);

  /** 边冻结查询（票 14 剪断工具内部缝）：与 Delete 同一 isEdgeFrozen——见 controller-types。 */
  isEdgeLocked = (edgeId: string): boolean => this.edits.isEdgeLocked(edgeId);

  moveNode = (nodeId: string, x: number, y: number): void => this.edits.moveNode(nodeId, x, y);
  /** 边宿主数据浅合并（票 15）：恰一张快照/未知与空 patch false——见 controller-types。 */
  setEdgeData = (edgeId: string, patch: Readonly<Record<string, unknown>>): boolean =>
    this.edits.setEdgeData(edgeId, patch);
  setNodeData = (nodeId: string, patch: Readonly<Record<string, unknown>>): void =>
    this.edits.setNodeData(nodeId, patch);

  toggleNodeCollapsed = (nodeId: string): boolean => this.edits.toggleNodeCollapsed(nodeId);

  copySelection = (): string | undefined => this.pasteboard.copy();
  paste = (text?: string): ReadonlySet<string> | undefined => this.pasteboard.paste(text);
  duplicateSelection = (offset?: Point): ReadonlySet<string> | undefined =>
    this.duplicate.run(offset);
  toggleGroupSelection = (): boolean => this.layout.toggleGroup();
  fitGroupsToContents = (): number => this.layout.fitGroups();
  /** 分组折叠/展开 toggle（票 10）：只读拦截（false 零快照）；图效果归排布协作件。 */
  toggleGroupCollapsed = (groupId: string): boolean =>
    !this.readOnlySlot.value && this.layout.toggleGroupCollapsed(groupId);
  /** 组框缩放+成员结算（票 12）：恰一张快照——语义见 controller-types。 */
  resizeGroup = (groupId: string, bounds: Bounds): boolean =>
    this.layout.resizeGroup(groupId, bounds);

  alignSelection(axis: AlignAxis): boolean {
    return this.layout.align(axis);
  }

  distributeSelection(axis: DistributeAxis): boolean {
    return this.layout.distribute(axis);
  }

  /** 批量位置预览帧（票 07 间距手柄）：写视图不落快照——语义见 controller-types。 */
  previewNodePositions(positions: ReadonlyMap<string, Point>): void {
    this.gap.preview(positions);
  }

  /** 批量位置松手收口（票 07）：有未落账位移恰一张快照——语义见 controller-types。 */
  commitNodePositions(): boolean {
    return this.gap.commit();
  }

  autoLayout(options?: AutoLayoutOptions): boolean {
    return this.layout.autoLayout(options);
  }

  autoLayoutSelection(options?: AutoLayoutOptions): boolean {
    return this.layout.autoLayoutSelection(options);
  }

  stackNodes(ids: readonly string[], options?: StackNodesOptions): boolean {
    return this.layout.stack(ids, options);
  }

  convertSelectionToSubgraph = (): boolean =>
    convertSelectionToSubgraph(this.subgraph.plan(), {
      root: () => this.root,
      setRoot: (root) => (this.root = root),
      path: () => this.nav.current,
      refreshView: () => this.refreshView(),
      setSelection: (state) => (this.loop.selectionState = state),
      commit: () => this.snapshots.commit(this.root),
      notify: () => this.notify(),
    });

  enterSubgraph = (id: string, fitSize?: FitSize): boolean => this.navigator.enter(id, fitSize);

  exitSubgraph = (fitSize?: FitSize): boolean => this.navigator.exit(fitSize);

  navigateTo = (path: readonly string[], fitSize?: FitSize): boolean =>
    this.navigator.navigateTo(path, fitSize);

  navigateBack = (): boolean => this.navigator.back();

  setViewport = (viewport: CanvasViewport): void => this.viewports.set(viewport);

  fitView = (width: number, height: number, margin?: number): boolean =>
    this.viewports.fit(width, height, margin);

  setZoom = (scale: number, options?: SetZoomOptions) => this.viewports.setZoom(scale, options);
  zoomBy = (factor: number): boolean => this.viewports.zoomBy(factor);
  setZoomLocked = (locked: boolean): void => this.viewports.setZoomLocked(locked);
  isZoomLocked = (): boolean => this.viewports.isZoomLocked();

  dispatchInput(event: KernelInputEvent): void {
    this.loop.dispatch(event);
  }
  /** 只读姿态（票 14）：旁挂开关/查询——语义见 controller-types 同名 JSDoc。 */
  setReadOnly(readOnly: boolean): void {
    this.readOnlySlot.set(readOnly);
  }
  isReadOnly = (): boolean => this.readOnlySlot.value;
  setNodeLocks = (locks: NodeLockInput | undefined): void => this.loop.setLocks(locks);
  setConnectionRules = (rules: ConnectionRules | undefined): void => this.loop.setRules(rules);
  setEdgeShape = (shape: EdgeShape | undefined): void => this.loop.setEdgeShape(shape);
  setInputPointer = (pointer: CanvasInputPointer | undefined): void =>
    this.loop.setInputPointer(pointer);
  getInputPointer = (): ResolvedInputPointer => this.loop.inputPointer;
  /** 吸附配置/参考线/候选场（票 08 渲染层内部缝——宿主只经 CanvasView.snap 配置）。 */
  setSnapOptions(snap: boolean | SnapOptions | undefined): void {
    this.snapActions.setOptions(snap);
  }
  getSnapGuides(): readonly SnapGuide[] {
    return this.snapActions.visibleGuides(this.loop.selectionState.gesture.kind === 'drag');
  }
  snapArena(movingIds: ReadonlySet<string>): SnapArena | undefined {
    return this.snapActions.arena(this.graph, this.loop.viewport, this.sizeSource(), movingIds);
  }
  setSnapGuides(guides: readonly SnapGuide[]): void {
    this.snapActions.setGuides(guides);
  }
  getContextHitAt = (x: number, y: number): ContextHit => this.loop.contextHitAt(x, y);
  getContextMenuState = (): ContextMenuOpen | undefined => this.loop.contextMenu;

  closeContextMenu = (): void => this.loop.closeContextMenu();

  canUndo = (): boolean => this.history.canUndo();
  canRedo = (): boolean => this.history.canRedo();
  undo = (): boolean => this.history.undo();
  redo = (): boolean => this.history.redo();
  /** 历史时间线条目（票 05）：标签读取时差分，不暴露图快照。 */
  getHistory = (): readonly HistoryEntry[] => this.history.getHistory();
  /** 跳转任意历史格（票 05）：与连续 undo/redo 等价；越界 false。 */
  jumpToHistory = (index: number): boolean => this.history.jumpToHistory(index);
  toUiFormat = (): CanvasUiFormat => toUiFormat(this.root, this.loop.viewport);
  exportSVG = (options?: ExportImageOptions): string => this.exports.svg(options);
  exportPNG = (options?: ExportPngOptions): Promise<Blob> => this.exports.png(options);

  /** 命令式变更收口（票 01-10 各命令路）：容器写回+级联 prune+视图重取+选区修剪+恰一张快照+通知。 */
  mutate(next: CanvasGraphState): void {
    this.writeView(next);
    this.loop.selectionState = pruneSelection(this.loop.selectionState, this.graph);
    this.snapshots.commit(this.root);
    this.notify();
  }

  /** 外部摄入收口（票 34）：写根态+级联 prune+视图重取+选区修剪+通知——恒零快照（栈再锚归 ExternalGate 先行）。 */
  absorbExternal(next: CanvasGraphState): void {
    this.root = pruneSubgraphCascades(next);
    this.refreshView();
    this.loop.selectionState = pruneSelection(this.loop.selectionState, this.graph);
    this.notify();
  }

  /** 派生尺寸查询源（票 21 单点）：注册表+根态记录集——视图无关，容器切换/根态变更后恒新鲜重建。 */
  sizeSource(): DefSource {
    return { registry: this.registry, subgraphs: this.root.subgraphs };
  }

  /** 容器写回收口：withContainer 落三集→级联 prune→路径钳制→视图缓存重取；快照/通知归调用方（手势帧 vs 命令的粒度差异）。 */
  writeView(next: CanvasGraphState): void {
    this.root = pruneSubgraphCascades(withContainer(this.root, this.nav.current, next));
    this.nav.clamp();
    this.refreshView();
  }

  /** 视图缓存重取（路径已钳制——containerViewAt 不抛）。 */
  refreshView(): void {
    this.graph = containerViewAt(this.root, this.nav.current);
  }

  notify(): void {
    this.liftSlot.reconcile(); // 节点消亡/切容器：清侧车+abort（通知归本次）
    for (const listener of [...this.listeners]) listener();
  }
}

/** 泛型槽（票 55）：TNode=判别联合节点型；实现恒宽断言归工厂；界=CanvasNode 宽形（ReturnType 按约束实例化——详 controller-types 头注）。 */
export function createCanvasController<TNode extends CanvasNode = CanvasNode>(
  options: CanvasControllerOptions,
): CanvasController<TNode> {
  return new CanvasControllerImpl(options) as CanvasController as CanvasController<TNode>;
}

export type { CanvasController, CanvasControllerOptions } from './controller-types';
