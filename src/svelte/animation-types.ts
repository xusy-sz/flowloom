/** 动画触发面的类型面（票 12，吃 05 §2 与 21 §4 的频道/统一 run 修订）：飞行计划、
 * 入场目标、门糖选项与驱动缝——从 controller-types 外置守 400 行红线（canvas-props
 * 先例），由 controller-types re-export 保持引用面。纯类型，零运行时。 */
import type {
  AnimationChannel,
  AnimationResultReason,
  AnimationRun,
  Bounds,
  EaseName,
  LiftRunRequest,
} from '../kernel/index';

/** 飞行目标（05 §2）：节点 id 并集包围盒 / 图坐标点 / 图坐标矩形——同一条目标路。 */
export type FlyTarget =
  | { kind: 'ids'; ids: readonly string[] }
  | { kind: 'point'; x: number; y: number }
  | { kind: 'rect'; x: number; y: number; width: number; height: number };

/** 镜头飞行计划（只动视口不动图；Q7 参数走 plan 显式）。 */
export interface FlyPlan {
  to: FlyTarget;
  /** 绝对目标缩放；缺省=保持当前（纯平移，Q7）。 */
  scale?: number;
  /** 落点比例（屏幕宽度），缺省 camera.anchor；y 恒居中。 */
  anchor?: number;
  /** 缺省 camera.focusDuration（460）。 */
  duration?: number;
  /** 缺省 camera.easing。 */
  easing?: EaseName;
}

/** 入场 run 选项：本批是否跟镜头（缺省 true）。 */
export interface EntryRunOptions {
  camera?: boolean;
}

/** `applyExternal*` 的动画选项（门糖）：不传=静默入库（零 run，存量零变化）。 */
export interface AnimatedApplyOptions {
  animate: true | EntryRunOptions;
  /** 取消本批动画（图照常应用，Promise resolve reason:'aborted'）。 */
  signal?: AbortSignal;
}

/** 入场目标（05 §2）：外部门按吸收后根态 id 差集算；保留型节点/机器边恒不在内。 */
export interface EntryTargets {
  /** 新增节点（不含保留型）。 */
  nodes: readonly string[];
  /** 新增边（两端皆非保留型；不含机器边）。 */
  edges: readonly string[];
  /** 退场淡出用（不计入 Promise）。 */
  removedNodes: readonly string[];
  removedEdges: readonly string[];
  /** 新增节点并集包围盒（无新增节点 → undefined）。 */
  rect?: Bounds;
}

/** 驱动缝（渲染层内部面，onLinkEmptyDrop 先例）：CanvasView 挂载时赋值、卸载时
 * 清空；每频道至多一个 run（21 §4），新同频道 run 顶替旧 run（superseded），
 * 频道间并行。`lift` 效果归 22——本票只出接口与占位（instant/noop）。 */
export interface AnimationDriver {
  entry(targets: EntryTargets, options: EntryRunOptions): AnimationRun;
  fly(plan: FlyPlan): AnimationRun;
  lift(request: LiftRunRequest): AnimationRun;
  /** 无频道=全部（视图卸载）；有频道=该频道当前 run。 */
  abort(reason: AnimationResultReason, channel?: AnimationChannel): void;
}
