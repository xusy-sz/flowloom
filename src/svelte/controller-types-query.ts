/** CanvasController 公共接口面·查询/摄入/动画段（票 01 自 controller-types.ts 拆出
 * 的组合片段——宿主仍只认 CanvasController 复合面，本文件不入 barrel）：状态读取、
 * 外部摄入、入场动画与抬升查看。后续新增查询/动画方法在此扩面，不再挤复合面。 */
import type {
  CanvasEdge,
  CanvasGraphState,
  CanvasNode,
  CanvasViewport,
  ExternalChangeSet,
  ExternalGraph,
  KernelInputEvent,
  LinkMachineState,
  NodeRegistry,
  RerouteMachineState,
  SelectionMachineState,
  SnapArena,
  SnapGuide,
  SnapOptions,
  ViewportMachineState,
  ViewportLimits,
} from '../kernel/index';
import type { AnimationResult } from '../kernel/index';
import type { AnimatedApplyOptions, AnimationDriver, FlyPlan } from './animation-types';
import type { CommandActions } from './command-actions';

export interface CanvasControllerQuery<TNode extends CanvasNode<unknown, string>> {
  readonly registry: NodeRegistry;
  /** 视口缩放上下限的只读公共面（票 12，05 §2：镜头目标夹取用；impl 既有 limits
   * 字段的开放面——写入面不开放，构造期 options.viewportLimits 定值）。 */
  readonly viewportLimits: ViewportLimits;
  /** 动画驱动缝（票 12，onLinkEmptyDrop 先例）：**渲染层内部面**——CanvasView 挂载
   * 时赋值、卸载时清空（仅仍是自己时）；多视图共享 controller 时最后挂载者生效
   * （多实例隔离沿用现约定，不做广播）。宿主一般不需要读写本字段。 */
  animationDriver: AnimationDriver | undefined;
  /** 命令注册制面（票 14，story 27/28）：内建九命令已注册（撤销/重做/复制/粘贴/
   * 删除选中/取消手势/适配全图/成组解组/转子图——量测与系统桥类执行体由 CanvasView
   * 挂载时覆写）+默认键位表在册；宿主 register 注册自家命令、bind/unbind 换键位、
   * execute 执行（工具条按钮与键位同源）、bindings+serializeKeyBindings 存档。
   * 键位只在画布聚焦域触发（不劫持宿主全局键——接线在渲染层）。 */
  readonly commands: CommandActions;
  getState(): CanvasGraphState;
  getViewport(): CanvasViewport;
  /** 视口交互机状态快照（panning/spaceDown——渲染层光标等随动依据）。 */
  getViewportMachineState(): ViewportMachineState;
  /** 选区机状态快照（selected 集+在途手势——渲染层高亮/框选矩形随动依据）。 */
  getSelectionState(): SelectionMachineState;
  /** 选中节点对象数组（票 44 便捷 getter，P5）：kernel selectedNodes 投影——图序
   * 保形（与点选次序无关）、空选区空数组。「getSelectionState().selected 是 id
   * 集、找出选中的那个节点宿主要自己遍历」的接缝收口；非响应式场景（事件处理
   * 器/断言）用此面，响应式跟随用 createSelectionStore。 */
  getSelectedNodes(): TNode[];
  /** 选中边对象数组（票 13，`getSelectedNodes` 的边侧姊妹）：kernel `selectedEdges`
   * 投影——图序保形（与点选次序无关）、边对象同引用（图不可变值语义）；空边集空
   * 数组。边选中是交互态（选区机 `edges` 集），不进图/undo/semanticHash。 */
  getSelectedEdges(): CanvasEdge[];
  /** 程序化边选中（票 13，宿主 API；指针点边同走选区机同一迁移函数）：未知边
   * no-op 返回 false（零图变/零快照/零通知）；`additive`=在边集里切换该边且保留
   * 节点选区（共存），否则=替换整选区（节点清空、只留该边）。选区是交互态：
   * 恒零图变零快照，仅在确实变化时通知一次；只读姿态不拦（选=看，Delete 才拦）。 */
  selectEdge(edgeId: string, options?: { readonly additive?: boolean }): boolean;
  /** 清空边选中（票 14，`CanvasView.edgeHidden` 进入隐藏时渲染层调用）：只清边集，
   * 节点选区与在途手势保留；选区是交互态——零图变零快照，确有变化才通知一次
   * （已空 false 零通知）。 */
  clearEdgeSelection(): boolean;
  /** 边冻结查询（票 14 **渲染层内部缝**，悬停剪断工具消费）：与 Delete 同一 kernel
   * `isEdgeFrozen` 判据（任一端节点锁定=冻结）；宿主正常无需调用。只读查询——
   * 零图变零快照零通知。 */
  isEdgeLocked(edgeId: string): boolean;
  /** 连线机状态快照（在途手势——渲染层预览线/改连隐藏随动依据）。 */
  getLinkState(): LinkMachineState;
  /** reroute 机状态快照（票 11，在途手势——渲染层中继点拖拽高亮随动依据）。 */
  getRerouteState(): RerouteMachineState;
  subscribe(listener: () => void): () => void;
  /** 外部静默摄入·变更单门（票 34，票 29 七裁——原语主名）：分栏信封（节点/边/组
   * 三集各 upsert+remove 显式删）整单应用。恒零快照——外部变化不占历史格，但进门
   * 前快照栈再锚（undo/redo 两堆+当前值逐张补拍同一变更）：撤销/重做后外部变化恒
   * 存活、撤销严格只回退用户操作；redo 不清。一调用至多一次通知（零变化零通知——
   * 宿主并单递一次=节流定在门上）；无返回值以通知为准。三态保全：镜头不动/选区经
   * prune 收缩（选中票被同步删即剔出）/在途手势终止（票 04 已知边界——拖拽中同步
   * 撞入这一下白拖不炸）。字段政策：data 整包替换（缺省读 {}）、typeId/几何视图字
   * 段既有节点恒不写、边连通可写拐点不写（换端点旧拐点消亡）、组名单可写框自适应；
   * 新节点落位四级阶梯=坐标照用→below 正下方→near 近旁提示→内容包围盒右外缘一步（空图原点，
   * 确定性重放恒同）。辖域=根容器（导航无关）；子图容器居民 id 冲突与保留型铸造/
   * 涂写 fail-loud；形状坏抛错指明字段（抛错零副作用）。 */
  applyExternal(changes: ExternalChangeSet): void;
  /** 入场动画糖（票 12，05 §2 入口一）：应用同一批变更并**同步武装**入场 run，返回
   * 「本批视觉轨道走完」的一条 Promise（永不 reject——失败路径皆 resolve + reason）。
   * 目标=吸收后根态 id 差集（含级联 prune；保留型/机器边剔除）；空目标/关档/减动/
   * 无驱动层 → `{completed:true, instant:true}`；`signal` 取消 → 图照应用、resolve
   * `reason:'aborted'`。不传 options 的重载保持 void（存量零变化）。 */
  applyExternal(
    changes: ExternalChangeSet,
    options: AnimatedApplyOptions,
  ): Promise<AnimationResult>;
  /** 外部静默摄入·整图门（糖）：incoming 全量对根容器按编号对账差分成变更单，再走
   * applyExternal 同一条执行路（两门一道语义一份）。「册上没有=删除」——残缺全量按
   * 删除清场（三集列皆必填：不镜像的集显式 []，或按数据源完整度改走变更单门）；保
   * 留型节点（子图占位）与挂其上的边是画布机器面不入账不删除；同值客不入单（幂等
   * 重放零通知零状态变）。undo/快照/三态语义同 applyExternal。短名别名 `applyGraph`
   * 同参同效（票 58——JSDoc 互指，本名恒主名）。 */
  applyExternalGraph(graph: ExternalGraph): void;
  /** 入场动画糖（整图门同款）：差集取整图差分后的同一批变更；语义同
   * `applyExternal(changes, options)` 重载。 */
  applyExternalGraph(graph: ExternalGraph, options: AnimatedApplyOptions): Promise<AnimationResult>;
  /** applyExternalGraph 的别名（票 58，AI 可发现性）：同参同效同门（恒零快照/栈再
   * 锚/三集契约全随行），**applyExternalGraph 恒主名**。缘由：JS 宿主（尤其 agent）
   * 自然猜 applyGraph——方法不存在是裸 TypeError，任何报错机制都拦不到库代码运行
   * 之前，猜错的 catch 吞错即静默死腿（两处消费者实测）；别名让合理猜测直接命
   * 中，对吞错误的宿主也有效。 */
  applyGraph(graph: ExternalGraph): void;
  /** 别名同款的入场动画糖（票 12）：`applyGraph(graph, { animate })` ≡
   * `applyExternalGraph(graph, { animate })`。 */
  applyGraph(graph: ExternalGraph, options: AnimatedApplyOptions): Promise<AnimationResult>;
  /** 镜头飞行（票 12 入口二，05 §2）：只移动视口不动图；无驱动层 → instant；
   * `signal` 取消 → resolve `reason:'aborted'`（永不 reject）。plan.to 支持节点 id
   * 并集/图坐标点/矩形；scale 绝对（缺省保持当前=纯平移）、anchor 缺省
   * camera.anchor、duration 缺省 camera.focusDuration、easing 缺省 camera.easing。 */
  animate(plan: FlyPlan, opts?: { signal?: AbortSignal }): Promise<AnimationResult>;
  /** 抬升查看（票 22，21 §7 加性面）：把当前容器内的 content 档节点抬成细节卡。
   * **旁挂侧车**（lift-slot.ts 先例 read-only-slot）：liftedId 不进图数据/undo/
   * 序列化/semanticHash/getState/toUiFormat/剪贴板、恒不落快照、不被 applyExternal
   * 整包替换冲掉（节点不存在/切容器才清）。有效 lift=节点存在+非保留型+
   * chrome:'content'；无效 → `{completed:false, reason:'noop'}` 零状态变化零通知。
   * 动效只在**关→开**跑，返回开场 run 的 `finished`（永不 reject：完成
   * `completed:true`；`closeLift()` 中途 → `aborted`；切换节点顶替 → `superseded`；
   * 视图卸载 → `disposed`；关档/减动/无驱动/无 lift 视图面 → `instant`）。开着时
   * `lift(id2)` 瞬时换内容不再 FLIP；重激活同一节点 no-op（在途返回其 finished）。
   * `getLiftedId()` 在关闭开始时立即 undefined（退场窗口内 DOM 仍在）；通知经
   * subscribe 开/关/切换/失效各恰一次，同值不通知。不改选区——内建手势只在
   * CanvasView `lift` 开启且只读姿态下由双击/Enter 触发（编辑态只走本方法）。 */
  lift(nodeId: string): Promise<AnimationResult>;
  /** 收起细节卡（票 22）：立即清侧车、`aborted` 在途开场 run、焦点由渲染层立即
   * 归还画布根；退场淡出不 await（160ms 归视图层）。未开 no-op 零通知。 */
  closeLift(): void;
  /** 当前抬升节点 id（未开 undefined；关闭一开始即 undefined）。 */
  getLiftedId(): string | undefined;
  /** 归一化输入事件派发进内核交互机（票 01 起「归一化事件→内核」唯一入口）。 */
  dispatchInput(event: KernelInputEvent): void;
  /** 当前吸附参考线（票 08 **渲染层内部缝**）：仅拖动手势中且 CanvasView.snap
   * 开启时非空；手势结束/空闲恒空数组（侧车态，不进图/undo/序列化）。宿主正常
   * 只经 CanvasView.snap prop 配置，无需调用本方法。 */
  getSnapGuides(): readonly SnapGuide[];
  /** 吸附候选场（票 08/12 **渲染层内部缝**）：CanvasView.snap 关档时 undefined；候选
   * 已按视口剔除并排除 movingIds（组框缩放传成员 id——框边只吸附其他节点）。宿主
   * 正常只经 CanvasView.snap 配置，无需调用本方法。 */
  snapArena(movingIds: ReadonlySet<string>): SnapArena | undefined;
  /** 拖动帧参考线写入（票 08 **渲染层内部缝**）：派发环把选区机结果（含票 03 复核
   * 的 Alt 复制越阈帧）写进侧车槽，渲染层经 getSnapGuides 读；手势结束写空数组。
   * 参考线是呈现旁挂（不进图/undo/序列化），宿主正常只经 `CanvasView.snap` 配置。 */
  setSnapGuides(guides: readonly SnapGuide[]): void;
  /** CanvasView.snap prop 的声明式写入缝（票 08 **渲染层内部面**——非宿主 API；
   * 与 animationDriver 同档：CanvasView 挂载/变更写槽、卸载复位关闭）。 */
  setSnapOptions(snap: boolean | SnapOptions | undefined): void;
}
