/** 多选批量连线的渲染层视图（票 16，spec §4.13——placement.svelte.ts 同款工具
 * 模块）：连接柄几何/在途拖动/预览线/落点解析全住本模块，BatchConnectHandle
 * 只留模板与指针接线。
 *
 * 显隐：选中普通节点（非保留型占位/代理）≥2 且选区/连线/reroute 三机手势全
 * idle、非只读——柄不出现在拖动/框选/连线手势中途，故不抢既有手势；柄按压自吞
 * 冒泡（画布根收不到 pointerdown），松手后选区原样（柄不改选区）。
 *
 * 几何：柄=选中普通节点包围盒右边中点（graph 域 nodesBounding 单源），渲染在
 * .fl-world 变换层内随平移缩放；按钮视觉经 1/scale 反补保持屏幕恒定尺寸。
 *
 * 落点：端口优先（PortHit 直传，含 side——同侧/非法由内核校验拒），其次目标
 * 节点体（内核取该节点首个输入口）；真空白回落既有搜索落位路——起拖口=图序首个
 * 带输出口的选中源，确认走 placeNodeConnected 的单连（v1 不做空白批量落位）。
 * 目标解析在松手帧重算（移动帧只更新预览与合法色，不碰图不落快照）。
 *
 * 手势级快照：本模块零图写；一次松手只调 controller.connectSelectionTo 一次——
 * 内核全兼容者建边、跳过不兼容，恰一张快照；结果经 onBatchConnect 回调宿主。
 * 只读：柄隐藏+松手早退（命令路另有门面拦截，双保险）。 */
import { onDestroy } from 'svelte';
import {
  effectiveNodeDef,
  hitTestNode,
  hitTestPort,
  hittableNodes,
  isReservedNode,
  nodesBounding,
  screenToGraph,
  type BatchConnectResult,
  type BatchConnectTarget,
  type CanvasGraphState,
  type CanvasViewport,
  type LinkMachineState,
  type Point,
  type PortHit,
  type RerouteMachineState,
  type SelectionMachineState,
} from '../kernel/index';
import type { CanvasController } from './controller';
import { elementRect } from './input-normalize';
import { linkPathD } from './link-path';

/** 点击/拖动判别阈值（屏幕 px）：柄上按下即松手视为点击（不建边不开搜索）。 */
const CLICK_SLOP_PX = 3;

/** 在途拖动快照（from=柄锚点图坐标；startClient=点击判别基准；逐帧重算目标）。 */
interface BatchDrag {
  from: Point;
  to: Point;
  startClient: Point;
  moved: boolean;
  target: BatchConnectTarget | undefined;
  valid: boolean;
}

/** 视图依赖（闭包 getter——prop/controller 变更时点读当前值）。 */
export interface BatchConnectViewDeps {
  controller: CanvasController;
  /** 画布根（client 坐标→画布本地屏幕坐标；jsdom 全零矩形=恒等）。 */
  root(): HTMLElement | undefined;
  /** 空白落点复用既有搜索落位开面（起拖端口+落点图坐标）。 */
  openLinkSearch(origin: PortHit, at: Point): void;
  /** 结果回调（CanvasView.onBatchConnect——宿主提示用；零条也报）。 */
  onResult(): ((result: BatchConnectResult) => void) | undefined;
}

/** 模板读面：显隐/柄锚/预览线/反补缩放+四路指针处理器。 */
export interface BatchConnectHandleView {
  readonly visible: boolean;
  readonly point: Point | undefined;
  readonly preview: { readonly d: string; readonly valid: boolean } | undefined;
  readonly inverseScale: number;
  start(event: PointerEvent, el: HTMLElement | null): void;
  move(event: PointerEvent): void;
  end(event: PointerEvent, el: HTMLElement | null): void;
  cancel(event: PointerEvent, el: HTMLElement | null): void;
}

/** 图/视口/三机/只读/在途拖动镜像（订阅直写——单个 $state 代理就地读写）。 */
interface ConnectState {
  graph: CanvasGraphState;
  viewport: CanvasViewport;
  selection: SelectionMachineState;
  link: LinkMachineState;
  reroute: RerouteMachineState;
  readOnly: boolean;
  dragging: BatchDrag | undefined;
}

/** 状态镜像：图/视口/三机/只读+在途拖动；订阅直写、只读翻转即收场。 */
function createConnectState(controller: CanvasController): ConnectState {
  const state = $state({
    graph: controller.getState(),
    viewport: controller.getViewport(),
    selection: controller.getSelectionState(),
    link: controller.getLinkState(),
    reroute: controller.getRerouteState(),
    readOnly: controller.isReadOnly(),
    dragging: undefined as BatchDrag | undefined,
  });
  const off = controller.subscribe(() => {
    state.graph = controller.getState();
    state.viewport = controller.getViewport();
    state.selection = controller.getSelectionState();
    state.link = controller.getLinkState();
    state.reroute = controller.getRerouteState();
    state.readOnly = controller.isReadOnly();
    if (state.readOnly) state.dragging = undefined;
  });
  onDestroy(() => off());
  return state;
}

/** 连接柄派生几何（显隐/柄锚/预览线/反补缩放）。 */
interface ConnectGeometry {
  readonly visible: boolean;
  readonly point: Point | undefined;
  readonly inverseScale: number;
  readonly preview: { readonly d: string; readonly valid: boolean } | undefined;
}

/** 派生几何：≥2 普通节点选中+三机 idle+非只读才出柄；柄=包围盒右边中点。 */
function createGeometry(controller: CanvasController, state: ConnectState): ConnectGeometry {
  const source = $derived({ registry: controller.registry, subgraphs: state.graph.subgraphs });
  const ordinary = $derived(
    state.graph.nodes.filter(
      (node) => state.selection.selected.has(node.id) && !isReservedNode(node),
    ),
  );
  const visible = $derived(
    ordinary.length >= 2 &&
      state.selection.gesture.kind === 'idle' &&
      state.link.gesture.kind === 'idle' &&
      state.reroute.gesture.kind === 'idle' &&
      !state.readOnly,
  );
  const point = $derived.by((): Point | undefined => {
    if (ordinary.length < 2) return undefined;
    const bounds = nodesBounding(source, ordinary);
    return { x: bounds.x + bounds.width, y: bounds.y + bounds.height / 2 };
  });
  const preview = $derived.by(() => {
    const drag = state.dragging;
    return drag === undefined ? undefined : { d: linkPathD(drag.from, drag.to), valid: drag.valid };
  });
  return {
    get visible() {
      return visible;
    },
    get point() {
      return point;
    },
    get inverseScale() {
      return 1 / state.viewport.scale;
    },
    get preview() {
      return preview;
    },
  };
}

/** 画布本地屏幕点（client 坐标减画布根矩形——归一化管线同款换算）。 */
function localOf(root: HTMLElement | undefined, clientX: number, clientY: number): Point {
  const rect = elementRect(root);
  return { x: clientX - rect.left, y: clientY - rect.top };
}

/** 落点目标：端口优先（PortHit 直传），其次节点体；空白=undefined（搜索路）。 */
function targetAt(controller: CanvasController, local: Point): BatchConnectTarget | undefined {
  const view = controller.getState();
  const nodes = hittableNodes(view);
  const world = { registry: controller.registry, subgraphs: view.subgraphs, nodes };
  const port = hitTestPort(controller.getViewport(), world, local);
  if (port !== undefined) {
    return { nodeId: port.nodeId, portId: port.portId, side: port.side };
  }
  const node = hitTestNode(controller.getViewport(), world, nodes, local);
  return node === undefined ? undefined : { nodeId: node.id };
}

/** 预览合法色（几何面：端口须 input、节点体须有输入口——校验单终判在松手帧）。 */
function targetUsable(
  graph: CanvasGraphState,
  controller: CanvasController,
  target: BatchConnectTarget | undefined,
): boolean {
  if (target === undefined) return false;
  if (target.portId !== undefined) return target.side === 'input';
  const node = graph.nodes.find((n) => n.id === target.nodeId);
  if (node === undefined) return false;
  return (effectiveNodeDef(controller.registry, graph.subgraphs, node)?.inputs.length ?? 0) > 0;
}

/** 点选过阈判（柄上按下即松手=空手势，不建边不开搜索）。 */
function movedPast(start: Point, event: PointerEvent): boolean {
  return Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX;
}

/** 空白落点起拖口：图序首个带输出口的选中源（搜索落位单连路用）。 */
function firstSourceOrigin(
  controller: CanvasController,
  selected: ReadonlySet<string>,
): PortHit | undefined {
  const view = controller.getState();
  for (const node of view.nodes) {
    if (!selected.has(node.id)) continue;
    const port = effectiveNodeDef(controller.registry, view.subgraphs, node)?.outputs[0];
    if (port !== undefined) return { nodeId: node.id, portId: port.portId, side: 'output' };
  }
  return undefined;
}

/** 指针捕获容错（jsdom/失效指针跳过——GapHandles 同法）。 */
function capture(el: HTMLElement | null, pointerId: number): void {
  try {
    el?.setPointerCapture(pointerId);
  } catch {
    /* 环境无捕获/指针失效：事件按冒泡到达按钮即可 */
  }
}

function release(el: HTMLElement | null, pointerId: number): void {
  try {
    el?.releasePointerCapture(pointerId);
  } catch {
    /* 无捕获环境/指针已失效 */
  }
}

/** 起拖帧：柄锚点+当前落点+点击判别基准（自吞冒泡由调用方先做）。 */
function beginDrag(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
  from: Point,
  event: PointerEvent,
): BatchDrag {
  const local = localOf(root(), event.clientX, event.clientY);
  const target = targetAt(controller, local);
  return {
    from,
    to: screenToGraph(controller.getViewport(), local),
    startClient: { x: event.clientX, y: event.clientY },
    moved: false,
    target,
    valid: targetUsable(controller.getState(), controller, target),
  };
}

/** 拖动帧：指针图坐标+目标解析+合法色（不碰图不落快照）。 */
function updateDrag(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
  drag: BatchDrag,
  event: PointerEvent,
): BatchDrag {
  const local = localOf(root(), event.clientX, event.clientY);
  const target = targetAt(controller, local);
  return {
    ...drag,
    to: screenToGraph(controller.getViewport(), local),
    moved: drag.moved || movedPast(drag.startClient, event),
    target,
    valid: targetUsable(controller.getState(), controller, target),
  };
}

/** 松手帧（一包传递守 4 参数红线）：拖到目标=批量连线恰一张快照；空白=搜索落位。 */
interface DropContext {
  controller: CanvasController;
  deps: BatchConnectViewDeps;
  drag: BatchDrag;
  event: PointerEvent;
  selected: ReadonlySet<string>;
}

/** 松手收口：点击柄=空手势；目标=controller 命令 + onBatchConnect；空白=搜索单连路。 */
function finishDrag(ctx: DropContext): void {
  const { controller, deps, drag, event } = ctx;
  if (!drag.moved && !movedPast(drag.startClient, event)) return;
  if (controller.isReadOnly()) return;
  const local = localOf(deps.root(), event.clientX, event.clientY);
  const target = targetAt(controller, local);
  if (target !== undefined) {
    deps.onResult()?.(controller.connectSelectionTo(target));
    return;
  }
  const origin = firstSourceOrigin(controller, ctx.selected);
  if (origin !== undefined) {
    deps.openLinkSearch(origin, screenToGraph(controller.getViewport(), local));
  }
}

/** 模板读面装配（几何读面+四路处理器一包——工厂只留接线）。 */
function handleViewOf(
  geometry: ConnectGeometry,
  handlers: Pick<BatchConnectHandleView, 'start' | 'move' | 'end' | 'cancel'>,
): BatchConnectHandleView {
  return {
    get visible() {
      return geometry.visible;
    },
    get point() {
      return geometry.point;
    },
    get preview() {
      return geometry.preview;
    },
    get inverseScale() {
      return geometry.inverseScale;
    },
    ...handlers,
  };
}

/** 连接柄视图工厂（CanvasView 每实例一建；模板经 BatchConnectHandle 读取面）。 */
export function createBatchConnectView(deps: BatchConnectViewDeps): BatchConnectHandleView {
  const { controller } = deps;
  const state = createConnectState(controller);
  const geometry = createGeometry(controller, state);

  function start(event: PointerEvent, el: HTMLElement | null): void {
    if (event.button !== 0 || state.dragging !== undefined || !geometry.visible) return;
    const from = geometry.point;
    if (from === undefined) return;
    event.stopPropagation();
    event.preventDefault();
    state.dragging = beginDrag(controller, deps.root, from, event);
    capture(el, event.pointerId);
  }

  function move(event: PointerEvent): void {
    const drag = state.dragging;
    if (drag === undefined) return;
    event.stopPropagation();
    state.dragging = updateDrag(controller, deps.root, drag, event);
  }

  function end(event: PointerEvent, el: HTMLElement | null): void {
    const drag = state.dragging;
    if (drag === undefined) return;
    event.stopPropagation();
    state.dragging = undefined;
    release(el, event.pointerId);
    finishDrag({ controller, deps, drag, event, selected: state.selection.selected });
  }

  function cancel(event: PointerEvent, el: HTMLElement | null): void {
    if (state.dragging === undefined) return;
    event.stopPropagation();
    state.dragging = undefined;
    release(el, event.pointerId);
  }

  return handleViewOf(geometry, { start, move, end, cancel });
}
