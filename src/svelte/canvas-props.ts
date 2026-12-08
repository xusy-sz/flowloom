/** CanvasView props 声明面（票 13 落地后外置，守 400 行红线）：props 是唯一枢纽，
 * 后续能力（富节点/动画/只读/剔除/缩放档/抬升）持续加键——类型块住独立模块，
 * 根组件只留解构与接线。全部为视觉/呈现旁挂面先例（edgeShape / edgeJump /
 * nodeStates 同款）：不进图数据、undo、序列化、semanticHash。 */
import type { Snippet } from 'svelte';
import type { CanvasController } from './controller';
import type { BackgroundOptions } from './background-props';
import type { ContextMenuItemsSource } from './context-menu';
import type { EdgeComponent } from './edge-components';
import type { EdgeLayer } from './edge-layer-canvas';
import type { FocusSet } from './focus-props';
import type { CanvasInput } from './input-props';
import type { CanvasLabels } from './labels';
import type { LodProp } from './lod-props';
import type { LiftProp } from './lift-props';
import type { NodeComponent } from './node-components';
import type { NodeState } from './node-states';
import type { WidgetComponent } from './widgets';
import type {
  AnimationConfig,
  BatchConnectResult,
  ConnectionRules,
  EdgeShape,
  NodeLockInput,
  SnapOptions,
} from '../kernel/index';

/** CanvasView 全量 props。 */
export interface CanvasViewProps {
  controller: CanvasController;
  /** 自定义 widget 注册位（kind→组件，词表项 kind 指名）——节点体控件覆盖
   * （票 21；PropertiesPanel 同形贯入——两入口同一覆盖面）。 */
  widgetComponents?: Record<string, WidgetComponent>;
  /** 富内容节点组件注册位（typeId→组件，票 04）：词表 `chrome:'content'` 型的
   * 内容区由该组件填满（标题条仍由库渲染）；未注册=空内容区，不回退三段式。 */
  nodeComponents?: Record<string, NodeComponent>;
  /** 自定义边内容单槽（票 15，spec §4.6/D2）：宿主返回 SVG 内容（标签/徽章/流动
   * 画），渲染在每条边路径与箭头之后；路径/箭头/命中区与选中/悬停 data 钩子仍由
   * 库负责。收 `{edge, selected, hovered, scale}`——单槽全边共用，宿主按
   * `edge.data.kind` 自行分支（v1 不引入边类型注册表）。不传=零 DOM 零行为变化；
   * 纯呈现旁挂：槽内容不进图数据/undo/序列化/semanticHash/导出。 */
  edgeComponent?: EdgeComponent;
  /** 右键菜单 items 注入源（票 31）：getItems 回调为主+静态数组糖，库零预置项；未注入=opt-out 原生菜单。 */
  contextMenuItems?: ContextMenuItemsSource;
  /** 节点状态袋（票 33）：nodeId→{data,vars} 双轨透传落节点根（零 kernel/undo 污染）。 */
  nodeStates?: Record<string, NodeState>;
  /** 结构面锁单（票 36）：谓词+编号集两形取并贯入 controller（旁边声明零快照）。 */
  nodeLocks?: NodeLockInput;
  /** 连接校验单（票 51）：谓词+矩阵两形 AND 贯入 controller（旁边声明零快照）。 */
  connectionRules?: ConnectionRules;
  /** 边形状全局缺省（票 52）：词表 per-type 覆盖优先；缺省 'bezier' 零行为变化。 */
  edgeShape?: EdgeShape;
  /** 跨线桥开关（票 53）：边-边交叉处半圆弧跳过；缺省 false 零行为变化
   * （纯图面风格约定——不进词表不进 kernel，箭头面同档）。 */
  edgeJump?: boolean;
  /** 边工具·悬停剪断（票 14，spec §4.5）：不传/false=关（零 DOM/零行为变化）；
   * true=悬停边约 400ms 在边中点显示剪断钮（`data-fl-edge-cut`=边 id），点击删边
   * 恰一张快照可撤销；指针离开/Esc 收起；触屏与只读姿态（readOnly）不启用。
   * 剪断钮只吃自身命中面（不抢画布手势），颜色走 `--fl-edge-cut-bg/-border/-fg`
   * token（带浅色回退）。纯呈现旁挂：不进图数据/undo/序列化/semanticHash。
   * **冻结边不出钮（有意为之，不静默放宽）**：任一端节点锁定即整条边冻结——全局
   * 锁契约「锁定节点不可拆线」优先于悬停工具便捷性（与 Delete 的 deletableEdgeIds
   * 同一 isEdgeFrozen 单点）；宿主若要剪冻结边，先解锁或走显式改连。 */
  edgeTools?: boolean;
  /** 隐藏全部连线（票 14，spec §4.5）：不传/false=关（DOM 与今天一致）；true=
   * 卸载连线视觉层及其几何派生订阅，保留图、连接关系/索引与素材引用——不影响
   * 剔除、LOD 与导出（导出恒吃图数据）。进入隐藏清空边选中（零图变零快照）；
   * 画布根落 `data-fl-edge-hidden="true"`。纯呈现旁挂：不进图/undo/序列化/
   * semanticHash。 */
  edgeHidden?: boolean;
  /** 2D 基础边层（票 18，spec §4.15）：缺省/`'svg'`=1.34.0 行为不变（全部边轨迹
   * 走 SVG）。`'canvas'`=简单边（无中继点/宿主内容/选中/悬停/动画/隐藏/邻接选中
   * 节点）的基础描边走单张 2D 位图——无箭头/标签/中继点/跨线桥/入场动画/选中光晕；
   * 箭头、命中、选中/悬停钩子、剪断与复杂边仍由 SVG 负责。`'auto'`=简单边数 ≥
   * `EDGE_LAYER_AUTO_THRESHOLD`（1000）时切 canvas。位图按 DPR 放大，超 8M 像素或
   * 2D 上下文缺席（jsdom）自动回退 SVG。纯渲染旁挂：不改图/序列化/`semanticHash`/
   * 交互语义；`edgeHidden` 仍整层卸载。 */
  edgeLayer?: EdgeLayer;
  /** 库产 aria-label 词表覆写（票 50）：画布根/折叠钮两态——缺省中文零行为变化。 */
  labels?: CanvasLabels;
  /** 聚焦/调暗集（票 13）：纯呈现旁挂；不传/null=关闭，空集=旗标亮零标记。 */
  focus?: FocusSet | null;
  /** 只读姿态（票 14，票 08 定稿）：controller 旁挂槽的声明式绑定——undefined=
   * 不表态、不碰槽（不会冲掉宿主先前 setReadOnly(true)）；true/false=挂载与变更
   * 时写槽，卸载或变回 undefined 复位 false。**不要与手调 controller.setReadOnly
   * 混用**（同一槽两套写入语义）。只读下保留看与导航（点选/框选/缩放/平移/右键
   * 宿主项/键盘导航/订阅通知），拦用户发起的一切图写入；程序化写面恒放行。
   * 画布根只给 `data-fl-read-only="true"`（仅 true 时出现；零内建 CSS/变量）。 */
  readOnly?: boolean;
  /** 动画配置（票 12，05 §2）：纯数据、可序列化、带 version；**不传=06 全套缺省**
   * （用户可直接 `applyExternal(g, { animate: true })` 就跑起来），关是
   * `mode:'none'`，不是「不传 prop」。改 prop 只影响下一次 run（过渡参数在开始那刻
   * 求值并缓存）。与 edgeShape/edgeJump 同款视觉旁挂面：不进图数据/undo/序列化/
   * semanticHash。 */
  animation?: AnimationConfig;
  /** 视口剔除（票 15，09 §1）：缺省/不传=关（DOM 与无剔除时一致）；`true`=全套
   * 缺省；对象档改保留圈与宿主常驻项。只压 DOM 挂载——图模型/nodeStates 袋/导出/
   * 命中/选区/undo/序列化零影响。 */
  cull?: boolean | CullOptions;
  /** 缩放档低配渲染（票 20，19 §1）：不传/`false`=关（DOM 逐字同今天，无
   * `data-fl-lod`）；`true`=三档缺省（low≤0.3 / mid≤0.6）；对象档改阈值、宿主
   * 点名恒全量 id 与 `selectionFull`（缺省 true）。按 `viewport.scale` 自动切档，
   * 阈值即控制口（无 mode 枚举；无 controller 面）。纯呈现旁挂：不进图数据/
   * undo/序列化/semanticHash；与剔除正交（剔除定成员，LOD 定保真度）。 */
  lod?: LodProp;
  /** 抬升查看（票 22，21 §1/§3/§5）：不传/`false`=关（DOM 逐字同今天、无
   * `data-fl-lift*`）；`true`=缺省上限框 560×420（含标题条）+ margin 24；对象档
   * `maxSize`/`margin`。只读姿态下双击/Enter（`fl:activate-selection`）内建开
   * content 档细节卡；可编辑画布只走 `controller.lift(id)`。纯呈现旁挂：卡片
   * 不进图数据/undo/序列化/semanticHash/导出/挂载计数；liftedId 侧车在 controller。 */
  lift?: LiftProp;
  /** 输入配置（票 02/04，spec §4.1——唯一新增的输入配置顶层 prop）：完整形状见
   * `input-props.ts`（`CanvasInput` = `keyboard.tabTraversal` + `pointer.emptyDrag` /
   * `boxModifier`）。undefined=不碰槽；子对象省略=该槽不写；对象变更即写；卸载或回
   * undefined 恢复挂载前的值（不硬复位，不冲掉宿主手调）。不持久化、不进图数据/
   * undo/序列化/semanticHash；多画布各自解析。 */
  input?: CanvasInput;
  /** 点阵/网格/十字背景（票 02，spec §4.10）：不传=不渲染（DOM 与 1.34.0 一致）；
   * 对象档 `variant` 必填，`gap` 为屏幕 px（缺省 24）、`size` 为点/线尺寸。背景挂
   * `.fl-world` 首子、`pointer-events: none`，随平移缩放并按 2 的幂自适应格距以使
   * 屏幕间距恒在 `[gap, 2×gap)`；颜色只走 `--fl-bg-dot/-line/-cross` token。纯呈现
   * 旁挂：不进图数据/undo/序列化/`semanticHash`，PNG/SVG 导出保持中性底。 */
  background?: BackgroundOptions;
  /** 世界坐标 overlay 槽（票 19，spec §4.14）：Svelte 5 无参 Snippet，内容渲染在
   * `.fl-world` 变换层内——随画布平移缩放，层序固定为节点之上、卫星 UI 之下
   * （由 DOM 插入点钉死，不提供 z-index 配置）。不传=零 DOM/零行为变化；不进图
   * 数据/undo/序列化/semanticHash，宿主经闭包拿 controller 读状态。**仅限 Svelte
   * 上下文宿主**：无 Svelte 上下文的宿主不能用此槽，改用自定义节点/卫星件。 */
  overlay?: Snippet;
  /** overlay 指针交互开关（票 19）：缺省 false=层 `pointer-events:none`，永不抢
   * 画布手势；true=层 `pointer-events:auto`，命中测试与内部手势全由宿主自理
   * （装饰子件自行设 none；需要画布不接同一事件时自行 stopPropagation）。 */
  overlayInteractive?: boolean;
  /** 拖拽吸附（票 08，spec §4.2）：不传/false=关（零行为/零 DOM 变化——1.34.0
   * 缺省）；`true`=全套缺省（阈值 8 屏幕 px、边+中心、参考线开）；对象档见
   * `SnapOptions`（thresholdPx/align/equalSpacing/multiSelect/resize/guides）。
   * 单节点/多选包围盒/整组拖动均吸附；Alt 按住拖动临时关闭（与票 03 复制手势
   * 按事件相位分层：pointer-down 的 Alt=复制、pointer-move 的 Alt=关吸附）；只读
   * 与程序化移动不吸附。参考线是世界坐标呈现旁挂（`--fl-guide*` token 可覆盖），
   * `pointer-events:none` 不合成画布事件；不进图/undo/序列化/semanticHash。
   * 等间距（票 09）：同行/同列候选对居中吸附，参考线带 distance/segments 标签；
   * `equalSpacing:false` 回到纯对齐。整组拖动按组框吸附（成员随框刚性平移）；
   * 组框缩放（票 12）是 `resize` 预置扩展位。 */
  snap?: boolean | SnapOptions;
  /** 多选批量连线结果回调（票 16，spec §4.13）：≥2 普通节点选中时选区包围盒右边
   * 出现连接柄，拖到目标节点/端口后报告内核结果 `{created, skipped}`（零条也报
   * ——宿主可提示「无可连源」；拖到空白的搜索落位路不报）。一次手势一张快照、
   * 选区不变；只读姿态不出柄不建边。纯呈现旁挂：回调不进图/undo/序列化。 */
  onBatchConnect?: (result: BatchConnectResult) => void;
}

/** 视口剔除选项（票 15，09 §1）。 */
export interface CullOptions {
  /** 视口外保留圈，**屏幕 px**（所有缩放档一致），缺省 200；clamp [0,2000]。 */
  overscanPx?: number;
  /** 宿主强制挂载的节点/边 id（常驻项——宿主自管语义；同时匹配两个命名空间）。 */
  pinnedIds?: readonly string[];
}
