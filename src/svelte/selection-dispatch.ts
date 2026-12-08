/** 选区机派发世界（票 08 自 dispatch-loop 抽出守 400 行红线）：镜头手势占用指针时
 * 不喂（panOccupied 单点守卫——多键交错不串结算，其余松开照喂防空格中途按下滞留
 * 手势）。图效果按手势级快照粒度落账：容器写回（含级联 prune）逐帧进行；commit
 * =true 恰 commit 一张快照（否则暂存不入队）。票 08：拖动帧先取候选场喂 world.snap，
 * 结果参考线写回协作者槽（与图同批通知）。zero 依赖注入（host/视口/锁/只读一包）
 * ——派发环只留一行委托。 */
import {
  reduceSelectionEvent,
  type CanvasGraphState,
  type CanvasViewport,
  type DuplicateResult,
  type EdgeShape,
  type KernelInputEvent,
  type NodeLocks,
  type NodeRegistry,
  type SelectionMachineState,
  type SnapArena,
  type SnapGuide,
  type ViewportMachineState,
} from '../kernel/index';
import { panOccupied } from './dispatch-guard';

/** 选区派发宿主（DispatchHost 的选区子集——structural 直接可传）。 */
export interface SelectionDispatchHost {
  view(): CanvasGraphState;
  readonly registry: NodeRegistry;
  readonly duplicate?: (graph: CanvasGraphState, selected: ReadonlySet<string>) => DuplicateResult;
  snapArena(movingIds: ReadonlySet<string>): SnapArena | undefined;
  setSnapGuides(guides: readonly SnapGuide[]): void;
  writeView(next: CanvasGraphState): void;
  commit(): void;
}

/** 派发上下文（宿主+镜头/锁/只读——调用时点读，不缓存）。 */
export interface SelectionDispatchContext {
  host: SelectionDispatchHost;
  viewport: CanvasViewport;
  locks: NodeLocks | undefined;
  readOnly: boolean;
  /** 边形状全局缺省（票 13：边路径命中跟形状连带——与 reroute 机同一几何源）。 */
  edgeShape?: EdgeShape;
}

/** 单次派发参数（状态+事件+前后视口机态——一包传递守 4 参数红线）。 */
export interface SelectionDispatch {
  state: SelectionMachineState;
  event: KernelInputEvent;
  prevMachine: ViewportMachineState;
  nextMachine: ViewportMachineState;
}

/** 选区机单事件落账：返回新选区机状态（图/快照副作用经 host）。 */
export function applySelectionEvent(
  context: SelectionDispatchContext,
  dispatch: SelectionDispatch,
): SelectionMachineState {
  const { host } = context;
  const { event } = dispatch;
  if (panOccupied(event, dispatch.prevMachine, dispatch.nextMachine)) return dispatch.state;
  if (event.type === 'pointer-down') host.setSnapGuides([]); // 新手势清旧线
  const view = host.view();
  const gesture = dispatch.state.gesture;
  // Alt 复制待定（票 03 复核）越阈帧同样吃候选场：选区源=当前选中集（副本起手后
  // 由 dragMove 按副本 id 计算移动矩形）。
  const movingIds =
    gesture.kind === 'drag'
      ? gesture.ids
      : gesture.kind === 'duplicate-pending'
        ? dispatch.state.selected
        : undefined;
  const snap =
    event.type === 'pointer-move' && movingIds !== undefined
      ? host.snapArena(movingIds)
      : undefined;
  const result = reduceSelectionEvent(
    dispatch.state,
    {
      graph: view,
      viewport: context.viewport,
      registry: host.registry,
      subgraphs: view.subgraphs,
      locks: context.locks,
      readOnly: context.readOnly,
      edgeShape: context.edgeShape,
      duplicate: host.duplicate,
      snap,
    },
    event,
  );
  if (result.graph !== view) host.writeView(result.graph);
  if (result.guides !== undefined) host.setSnapGuides(result.guides);
  if (result.commit) host.commit();
  return result.state;
}
