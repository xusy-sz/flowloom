/** 抬升查看视图接线（票 22，吃 21 §1/§3/§5/§6/§8）：CanvasView 的抬升派生面——
 * 输入＝controller 侧车 `getLiftedId()`、lift prop、图/视口尺寸/选区/只读/内容
 * 注册表与动画配置；输出＝细节卡的渲染模型、退场窗口状态与内建触发。
 *
 * 住独立模块（cull/lod 先例：根组件 400 行红线）。**自订阅** controller 与
 * viewSize 槽（revision 递增驱动 `$derived` 重算）：侧车不是 Svelte 反应式值，
 * getLiftedId 变化经 notify 进入本模块；图/选区/只读/内容表读取同一次冲刷。
 *
 * 收起语义（21 §5）：controller 关状态即开始——`getLiftedId()` 立即 undefined，
 * 卡片与背板在退场窗口（animation.lift.exitDuration，关档/减动为 0）内仍挂载并
 * 淡出；节点已消亡（删除/切容器）或 lift 关闭 → 瞬时收场（无退场）。选中变化
 * 关卡片（Tab/程序化/子图导航）；数据与程序化镜头变化不关。焦点归还画布根。
 */
import { untrack } from 'svelte';
import type { AnimationConfig, CanvasNode, Size } from '../kernel/index';
import {
  displayNodeTitle,
  isReservedNode,
  nodeCategoryColor,
  nodeChrome,
  nodeContentSize,
  resolveAnimationConfig,
} from '../kernel/index';
import type { CanvasController } from './controller';
import { liftCardGeometry, type LiftGeometry } from './lift-geometry';
import type { LiftProp } from './lift-props';
import { resolveLiftOptions } from './lift-props';
import { gatedByMode } from './motion-gate';
import type { NodeComponent } from './node-components';

/** 细节卡渲染模型（每次图/尺寸/选区变化重算；内容是当前图节点对象）。 */
export interface LiftCardModel {
  node: CanvasNode;
  title: string;
  typeLabel: string;
  category: string | undefined;
  /** 卡片画布本地屏幕矩形（几何单源）。 */
  left: number;
  top: number;
  cardWidth: number;
  cardHeight: number;
  /** 内容区尺寸（= 内容组件 props 的 width/height）。 */
  width: number;
  height: number;
  selected: boolean;
  readOnly: boolean;
  component: NodeComponent | undefined;
}

/** 抬升派生面（CanvasView 消费；不对外 barrel）。 */
export interface LiftView {
  /** lift prop 是否开启（true/对象）。 */
  readonly enabled: boolean;
  /** 卡片或退场窗口在场（画布根 `data-fl-lift-active`）。 */
  readonly active: boolean;
  /** 渲染模型（退场期间为关闭时快照；无卡 undefined）。 */
  readonly card: LiftCardModel | undefined;
  /** 退场窗口进行中（样式类/pointer-events 消费）。 */
  readonly exiting: boolean;
  /** 本次退场时长（ms；0=已瞬时收场）。 */
  readonly exitDuration: number;
  /** 打开代次（卡片内容键控/焦点进入的刷新信号——数据更新不重聚焦）。 */
  readonly openEpoch: number;
  /** 内建触发（只读+开档+content 档）：开卡返回 true，否则 false。 */
  activate(node: CanvasNode): boolean;
  /** 收起（Esc/背板/测试入口）。 */
  close(): void;
}

/** 接线输入（props getter 读在派生/事件时点——改 prop 立即生效）。 */
export interface LiftViewDeps {
  controller: CanvasController;
  lift(): LiftProp | undefined;
  nodeComponents(): Record<string, NodeComponent>;
  animation(): AnimationConfig | undefined;
  root(): HTMLElement | undefined;
  /** 节点 DOM id 前缀（卡片 id `${idPrefix}-lift`/标题 `${idPrefix}-lift-title`）。 */
  idPrefix: string;
}

/** 反应式状态袋（一个 `$state` 对象——生命周期函数可住模块级守函数行数红线）。 */
interface LiftState {
  lifted: string | undefined;
  /** controller 通知与 viewSize 变更共用的重算信号（侧车非响应式值）。 */
  revision: number;
  exitModel: LiftCardModel | undefined;
  exitMs: number;
  epoch: number;
  /** 开卡时的选区快照（选中变化即关卡片；数组比较零 Set 实例）。 */
  baseline: readonly string[];
}

/** 非反应式运行位（timer 是宿主对象不入 `$state` 深代理）。 */
interface LiftRuntime {
  timer?: ReturnType<typeof setTimeout>;
}

const EMPTY_BASELINE: readonly string[] = [];

/** 建抬升派生面：`$derived` 单点 + 自订阅生命周期（revision 冲刷图/选区/尺寸）。 */
export function createLiftView(deps: LiftViewDeps): LiftView {
  const state = $state<LiftState>({
    lifted: deps.controller.getLiftedId(),
    revision: 0,
    exitModel: undefined,
    exitMs: 0,
    epoch: 0,
    baseline: EMPTY_BASELINE,
  });
  const runtime: LiftRuntime = {};
  const enabled = $derived(liftEnabled(deps));
  const openModel = $derived.by(() => openModelOf(deps, state));
  const card = $derived(enabled ? (openModel ?? state.exitModel) : undefined);
  $effect(() => subscribeLift(deps, state, runtime));
  return liftApi(
    deps,
    state,
    () => enabled,
    () => card,
  );
}

/** 对外读面与方法（getter 读派生/状态，事件时点新鲜）。 */
function liftApi(
  deps: LiftViewDeps,
  state: LiftState,
  enabledOf: () => boolean,
  cardOf: () => LiftCardModel | undefined,
): LiftView {
  return {
    get enabled() {
      return enabledOf();
    },
    get active() {
      return cardOf() !== undefined;
    },
    get card() {
      return cardOf();
    },
    get exiting() {
      return state.exitModel !== undefined;
    },
    get exitDuration() {
      return state.exitMs;
    },
    get openEpoch() {
      return state.epoch;
    },
    activate: (node) => activateLift(deps, node, enabledOf()),
    close: () => deps.controller.closeLift(),
  };
}

/** 打开态模型（读 state.revision 建立依赖；图/尺寸/内容表/只读均在实时源上读）。 */
function openModelOf(deps: LiftViewDeps, state: LiftState): LiftCardModel | undefined {
  void state.revision;
  const id = state.lifted;
  if (id === undefined) return undefined;
  const graph = deps.controller.getState();
  const node = graph.nodes.find((candidate) => candidate.id === id);
  if (node === undefined) return undefined;
  const source = { registry: deps.controller.registry, subgraphs: graph.subgraphs };
  const viewSize: Size = deps.controller.viewSize.get() ?? { width: 0, height: 0 };
  const geometry = liftCardGeometry(
    nodeContentSize(source, node),
    viewSize,
    resolveLiftOptions(deps.lift()),
  );
  return cardModelOf(deps, node, geometry);
}

/** 渲染模型装配（标题/类别/类型 label/选区/只读/内容组件）。 */
function cardModelOf(deps: LiftViewDeps, node: CanvasNode, geometry: LiftGeometry): LiftCardModel {
  const registry = deps.controller.registry;
  const subgraphs = deps.controller.getState().subgraphs;
  return {
    node,
    title: displayNodeTitle(registry, subgraphs, node),
    typeLabel: registry.lookup(node.typeId)?.label ?? node.typeId,
    category: nodeCategoryColor({ registry, subgraphs }, node),
    left: geometry.card.x,
    top: geometry.card.y,
    cardWidth: geometry.card.width,
    cardHeight: geometry.card.height,
    width: geometry.content.width,
    height: geometry.content.height,
    selected: deps.controller.getSelectionState().selected.has(node.id),
    readOnly: deps.controller.isReadOnly(),
    component: deps.nodeComponents()[node.typeId],
  };
}

/** controller + viewSize 自订阅：revision 冲刷派生；侧车开/关/切换与选中变化在此收口。 */
function subscribeLift(deps: LiftViewDeps, state: LiftState, runtime: LiftRuntime): () => void {
  // 订阅回调里的 revision 写入走 untrack：viewSize.subscribe 立即回调一次，
  // 若在 effect 追踪内读写同一 state 会自触发重订阅（effect_update_depth_exceeded）。
  const bump = () =>
    untrack(() => {
      state.revision += 1;
    });
  const offController = deps.controller.subscribe(() => {
    bump();
    untrack(() => onNotify(deps, state, runtime));
  });
  const offSize = deps.controller.viewSize.subscribe(bump);
  return () => {
    offController();
    offSize();
    cancelExit(state, runtime);
  };
}

/** 侧车镜像：开/关/切换各恰一次走这里；同值只看选中是否变化（变了关卡片）。 */
function onNotify(deps: LiftViewDeps, state: LiftState, runtime: LiftRuntime): void {
  const next = deps.controller.getLiftedId();
  if (next === state.lifted) {
    if (next !== undefined && selectionChanged(deps, state)) deps.controller.closeLift();
    return;
  }
  if (next === undefined) beginClose(deps, state, runtime);
  else beginOpen(deps, state, runtime, next);
}

/** 选中变化判定（开卡快照 vs 当前选区）。 */
function selectionChanged(deps: LiftViewDeps, state: LiftState): boolean {
  const selected = deps.controller.getSelectionState().selected;
  return state.baseline.length !== selected.size || !state.baseline.every((id) => selected.has(id));
}

function beginOpen(deps: LiftViewDeps, state: LiftState, runtime: LiftRuntime, id: string): void {
  cancelExit(state, runtime);
  state.lifted = id;
  state.baseline = [...deps.controller.getSelectionState().selected];
  state.epoch += 1;
}

/** 收起：立即清侧车；有卡且仍可渲染 → 退场窗口（节点消亡/lift 关/关档时为瞬时）。 */
function beginClose(deps: LiftViewDeps, state: LiftState, runtime: LiftRuntime): void {
  const hadOpen = state.lifted !== undefined;
  const previous = openModelOf(deps, state);
  state.lifted = undefined;
  state.baseline = EMPTY_BASELINE;
  if (!hadOpen) return;
  restoreFocus(deps.root());
  if (previous === undefined || !liftEnabled(deps)) return;
  const ms = exitDurationOf(deps.animation());
  if (ms <= 0) return;
  state.exitMs = ms;
  state.exitModel = previous;
  runtime.timer = setTimeout(() => {
    runtime.timer = undefined;
    state.exitModel = undefined;
  }, ms);
}

function cancelExit(state: LiftState, runtime: LiftRuntime): void {
  if (runtime.timer !== undefined) clearTimeout(runtime.timer);
  runtime.timer = undefined;
  state.exitModel = undefined;
}

/** 内建触发：只读 + 开档 + content 档（保留型/其它档 false——分派面同词表源）。 */
function activateLift(deps: LiftViewDeps, node: CanvasNode, enabled: boolean): boolean {
  if (!enabled || !deps.controller.isReadOnly()) return false;
  const graph = deps.controller.getState();
  const source = { registry: deps.controller.registry, subgraphs: graph.subgraphs };
  if (isReservedNode(node) || nodeChrome(source, node) !== 'content') return false;
  void deps.controller.lift(node.id);
  return true;
}

function liftEnabled(deps: LiftViewDeps): boolean {
  const option = deps.lift();
  return option !== undefined && option !== false;
}

/** 退场时长（21 §4）：关档/减动 → 0（不退场）；否则 animation.lift.exitDuration。 */
function exitDurationOf(animation: AnimationConfig | undefined): number {
  const config = resolveAnimationConfig(animation);
  return gatedByMode(config) ? 0 : config.lift.exitDuration;
}

/** 焦点归还画布根（仅当焦点在卡片内：程序化关闭不抢宿主焦点）。 */
function restoreFocus(root: HTMLElement | undefined): void {
  if (root === undefined) return;
  const card = root.querySelector('[data-fl-lift]');
  const active = document.activeElement;
  if (card !== null && active !== null && card.contains(active)) root.focus();
}
