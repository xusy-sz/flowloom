/** CanvasController 公共接口面（票 01-10 命令/查询/导航的声明集）——与实现
 * （controller.ts 的 CanvasControllerImpl）分文件：实现守 400 行红线（票 07 起
 * dispatch-guard 抽取先例），类型面独立成模块便于宿主 type-only 引用。票 01 拆成
 * query/edit/state 三个组合片段（类型级重组——导出的 CanvasController 形状逐字
 * 不变）：后续票在对应片段扩面，复合面只留 Options/泛型头注/再导出。 */
import type {
  CanvasGraphState,
  CanvasNode,
  CanvasViewport,
  NodeRegistry,
  ViewportLimits,
} from '../kernel/index';
import type { CanvasControllerEdit } from './controller-types-edit';
import type { CanvasControllerQuery } from './controller-types-query';
import type { CanvasControllerState } from './controller-types-state';

export interface CanvasControllerOptions {
  registry: NodeRegistry;
  initialGraph?: CanvasGraphState;
  initialViewport?: CanvasViewport;
  undoLimit?: number;
  /** 视口缩放上下限（滚轮缩放与 fitView 共用）。 */
  viewportLimits?: ViewportLimits;
}

/** 泛型槽（票 55，票 42 裁 7）：TNode=宿主判别联合节点型（FlowloomNode<AppData>
 * 产物），读面/落位面随之收窄——getSelectedNodes/addNode/placeNode(Connected)/
 * setNodeData 五方法面；缺省=宽 CanvasNode 零变化。槽只挂方法（方法双变使窄
 * controller 可递给宽类型消费者[卫星件 props 等]）；回调属性（onNodeDoubleClick
 * 等）恒宽——函数属性严格逆变，挂槽会断赋值互通。getState/toUiFormat 恒宽
 * （图状态/序列化面不级联泛型）。TNode 是宿主断言非运行时校验：registry 驱动
 * 落位 data={} 也是合法值，必填形状的映射表宿主自行保证落位后先行 setNodeData。
 * 界=CanvasNode<unknown, string>（顶型——interface 形 data 也可入）；工厂/store
 * 侧界=CanvasNode 宽形：ReturnType 惯用型按**约束**实例化泛型签名，unknown 界会
 * 使 ReturnType<typeof createCanvasController> 断掉向卫星件宽面的赋值（interface
 * 形 data 宿主改 type alias 入槽）。 */
export interface CanvasController<TNode extends CanvasNode<unknown, string> = CanvasNode>
  extends CanvasControllerQuery<TNode>, CanvasControllerEdit<TNode>, CanvasControllerState {}

/** 动画触发面类型（票 12）：外置 animation-types.ts 守 400 行红线，此处 re-export
 * 保持 `controller-types` 的既有引用面（宿主 type-only 引用不断）。 */
export type {
  AnimatedApplyOptions,
  AnimationDriver,
  EntryRunOptions,
  EntryTargets,
  FlyPlan,
  FlyTarget,
} from './animation-types';

/** 缩放选项类型（票 04）：setZoom 的 anchor 面——宿主注解/再导出用。 */
export type { SetZoomOptions } from './controller-types-state';
